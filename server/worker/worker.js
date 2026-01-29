import { pool } from "../database/db.connection.js";
import https from "https";
import http from "http";
import os, { hostname } from "os";
import { URL } from "url";
import { setInterval } from "timers";

const CONFIG = {
  POLL_INTERVAL: process.env.WORKER_POLL_INTERVAL || 1000, // 1 SECOND
  POLL_INTERVAL_MS: process.env.WORKER_POLL_INTERVAL || 1000, // 1 SECOND (alias)
  WEBHOOK_TIMEOUT_MS: process.env.WORKER_WEBHOOK_TIMEOUT_MS || 30000, //30 SECOND
  HEARTBEAT_INTERVAL_MS: 300000, //30 SECONDS
  ERROR_BACKOFF_MS: 5000, // 5 SECONDS
  BATCH_SIZE: 10,
};
pool.on("connect", () => {
  console.log("Worker connected to the database");
});
pool.on("error", (error) => {
  console.log(`Error:`, error.message);
});

//worker name and id
const WORKER_ID = `worker_${process.pid}_${os.hostname()}_${Date.now()}`;

console.log(`Worker Id:${WORKER_ID}`);
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function calculateBackoff(attemptNumber) {
  const baseDelay = 60;
  const exponential = baseDelay * Math.pow(2, attemptNumber - 1);

  //added 25% jitter
  const jitter = exponential * 0.25 * (Math.random() * 2 - 1);
  const delay = exponential + jitter;

  const maxDelay = 3600;
  return Math.min(Math.max(delay, baseDelay), maxDelay);
}

function truncate(str, maxLength = 1000) {
  if (!str) return null;
  return str.length > maxLength ? str.substring(0, maxLength) + "..." : str;
}

function makeHttpRequest(url, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    let urlObj;

    try {
      urlObj = new URL(url);
    } catch (error) {
      return reject(new Error(`Invalid URL:${url}`));
    }
    const isHttps = urlObj.protocol === "https:";
    const httpModule = isHttps ? https : http;

    const payloadString = JSON.stringify(payload);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port || (isHttps ? 443 : 80),
      path: urlObj.pathname + urlObj.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payloadString),
        "User-Agent": "TaskFlow-Worker/1.0",
      },
      rejectUnauthorized: process.env.NODE_ENV === "production",
    };
    let timedOut = false;
    let responseData = "";
    const req = httpModule.request(options, (res) => {
      res.on("data", (chunk) => {
        if (!timedOut) {
          responseData += chunk.toString();
        }
      });
      res.on("end", () => {
        if (!timedOut) {
          clearTimeout(timer);
          resolve({
            statusCode: res.statusCode,
            header: res.headers,
            body: responseData,
          });
        }
      });
    });
    const timer = setTimeout(() => {
      timedOut = true;
      req.destroy();
      reject(new Error(`Request timeout after ${timeoutMs}ms`));
    }, timeoutMs);
    req.on("error", (error) => {
      if (!timedOut) {
        clearTimeout(timer);
        reject(error);
      }
    });
    req.write(payloadString);
    req.end();
  });
}

const LOCK_DURATION_SECONDS = 60 * 5; // 5 minutes default lease

async function findAndLockDueJobs() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT id,user_id,name,webhook_url,payload,schedule_type,run_at,interval_seconds,status,retry_count,max_retries 
    FROM jobs
    WHERE status  = 'scheduled'
    AND run_at <= NOW()
    ORDER BY run_at ASC
    LIMIT $1
    FOR UPDATE SKIP LOCKED
    `,
      [CONFIG.BATCH_SIZE],
    );

    const jobs = result.rows;

    if (jobs.length === 0) {
      await client.query("ROLLBACK");
      return [];
    }

    const jobIds = jobs.map((job) => job.id);
    await client.query(
      ` UPDATE jobs
      SET status = 'running',
          updated_at = NOW(),
          locked_until = NOW() + INTERVAL '5 minutes'
      WHERE id = ANY($1)`,
      [jobIds],
    );
    await client.query("COMMIT");
    return jobs;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function logExecution(jobId, attemptNumber, status, result) {
  await pool.query(
    `
         INSERT INTO job_executions (
      job_id, attempt_number, started_at, completed_at,
      status, response_code, response_body, error_message
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
        `,
    [
      jobId,
      attemptNumber,
      result.startedAt,
      result.completedAt,
      status,
      result.statusCode,
      truncate(result.body, 1000),
      truncate(result.error, 500),
    ],
  );
}

async function markJobCompleted(jobId) {
  await pool.query(
    `
    UPDATE jobs
    SET status = 'completed',
        updated_at = NOW()
    WHERE id = $1
  `,
    [jobId],
  );
}

async function markJobFailed(jobId) {
  await pool.query(
    `
    UPDATE jobs
    SET status = 'failed',
        updated_at = NOW()
    WHERE id = $1
  `,
    [jobId],
  );
}

async function scheduleRetry(job) {
  const newRetryCount = job.retry_count + 1;
  const backoffSeconds = calculateBackoff(newRetryCount);
  await pool.query(
    `
    UPDATE jobs
    SET retry_count = $1,
        run_at = NOW() + ($2 || ' seconds')::INTERVAL,
        status = 'scheduled',
        updated_at = NOW()
    WHERE id = $3
  `,
    [newRetryCount, backoffSeconds, job.id],
  );
  console.log(
    `[Job ${job.id}] Retry #${newRetryCount} scheduled in ${Math.round(backoffSeconds)}s`,
  );
}

async function rescheduleRecurringJob(job) {
  await pool.query(
    `
    UPDATE jobs
    SET run_at = run_at + ($1 || ' seconds')::INTERVAL,
        status = 'scheduled',
        retry_count = 0,
        updated_at = NOW()
    WHERE id = $2
  `,
    [job.interval_seconds, job.id],
  );

  console.log(
    `[Job ${job.id}] Recurring job rescheduled for ${job.interval_seconds}s from last run_at`,
  );
}

async function executeJob(job) {
  const startedAt = new Date();

  console.log(
    `[Job ${job.id}] Executing: ${job.name} (attempt ${job.retry_count + 1}/${job.max_retries + 1})`,
  );

  try {
    const response = await makeHttpRequest(
      job.webhook_url,
      job.payload,
      CONFIG.WEBHOOK_TIMEOUT_MS,
    );

    const completedAt = new Date();
    const duration = completedAt - startedAt;

    const isSuccess = response.statusCode >= 200 && response.statusCode < 300;
    const shouldRetry = response.statusCode >= 500 && response.statusCode < 600;

    console.log(`Job:${job.id} Response:${response.statusCode} ${duration}ms`);

    return {
      success: isSuccess,
      shouldRetry: shouldRetry,
      statusCode: response.statusCode,
      body: response.body,
      error: null,
      startedAt: startedAt,
      completedAt: completedAt,
      duration: duration,
    };
  } catch (error) {
    const completedAt = new Date();
    const duration = completedAt - startedAt;

    console.log(`[Job ${job.id}] Error: ${error.message} (${duration}ms)`);

    return {
      success: false,
      shouldRetry: true, // Network errors always retry
      statusCode: null,
      body: null,
      error: error.message,
      startedAt: startedAt,
      completedAt: completedAt,
      duration: duration,
    };
  }
}

async function processJob(job) {
  const attemptNumber = job.retry_count + 1;

  try {
    const result = await executeJob(job);

    const executionStatus = result.success ? "success" : "failed";

    await logExecution(job.id, attemptNumber, executionStatus, result);

    if (result.success) {
      console.log(`Job:${job.id} completed Successfully`);

      if (job.schedule_type === "recurring") {
        await rescheduleRecurringJob(job);
      } else {
        await markJobCompleted(job.id);
      }
    } else if (result.shouldRetry && job.retry_count < job.max_retries) {
      console.log(
        `Job ${job.id} ⟳ Scheduling retry (${attemptNumber}/${job.max_retries + 1})`,
      );
      await scheduleRetry(job);
    } else {
      console.log(
        `Job ${job.id} ✗ Permanently failed after ${attemptNumber} attempts`,
      );
      await markJobFailed(job.id);
    }
  } catch (error) {
    console.error(`[Job ${job.id}] Error processing job:`, error);
    await markJobFailed(job.id);
  }
}

async function sendHeartbeat() {
  try {
    await pool.query(
      `
            INSERT INTO worker_heartbeats (worker_id,last_heartbeat,status) VALUES ($1,NOW(),'alive') ON CONFLICT(worker_id) DO UPDATE SET last_heartbeat = NOW(),status = 'alive'`,
      [WORKER_ID],
    );
    console.log(`Heartbeat sent at ${new Date().toISOString()}`);
  } catch (error) {
    console.error("Error sending heartbeat:", error);
  }
}

function startHeartbeat() {
  sendHeartbeat();

  const heartbeatInterval = setInterval(
    sendHeartbeat,
    CONFIG.HEARTBEAT_INTERVAL_MS,
  );
  return heartbeatInterval;
}

async function cleanupDeadWorkerJobs() {
  try {
    const deadWorkersResult = await pool.query(`
      SELECT worker_id
      FROM worker_heartbeats
      WHERE last_heartbeat < NOW() - INTERVAL '2 minutes'
        AND status = 'alive'
    `);

    if (deadWorkersResult.rows.length > 0) {
      const deadWorkerIds = deadWorkersResult.rows.map((r) => r.worker_id);

      console.log(`cleanup found ${deadWorkerIds.length} dead workers`);
      await pool.query(
        `
        UPDATE worker_heartbeats
        SET status = 'dead'
        WHERE worker_id = ANY($1)
      `,
        [deadWorkerIds],
      );
    }
    const stuckJobsResult = await pool.query(`
        UPDATE jobs
      SET status = 'scheduled',
          retry_count = retry_count + 1,
          updated_at = NOW(),
          locked_until = NULL
      WHERE status = 'running'
        AND (locked_until < NOW() OR locked_until IS NULL)
      RETURNING id, name
        `);

    if (stuckJobsResult.rows.length > 0) {
      console.log(
        `[Cleanup] Reassigned ${stuckJobsResult.rows.length} stuck jobs (expired lease)`,
      );
      stuckJobsResult.rows.forEach((job) => {
        console.log(`[Cleanup] Reassigned job ${job.id}: ${job.name}`);
      });
    }
  } catch (error) {
    console.error("[Cleanup] Error during cleanup:", error);
  }
}

function startCleanupInterval() {
  const cleanupInterval = setInterval(cleanupDeadWorkerJobs, 60000);
  return cleanupInterval;
}

async function workerLoop() {
  console.log(
    `Worker Started polling (interval: ${CONFIG.POLL_INTERVAL_MS}ms)`,
  );

  while (true) {
    const cycleStart = Date.now();

    try {
      const jobs = await findAndLockDueJobs();

      if (jobs.length > 0) {
        console.log(`Worker Found ${jobs.length} due jobs`);

        for (const job of jobs) {
          await processJob(job);
        }
      }

      const elapsed = Date.now() - cycleStart;
      const sleepTime = Math.max(0, CONFIG.POLL_INTERVAL_MS - elapsed);

      if (sleepTime > 0) {
        await sleep(sleepTime);
      }
    } catch (error) {
      console.error("[Worker] Error in poll loop:", error);
      await sleep(CONFIG.ERROR_BACKOFF_MS);
    }
  }
}

let isShuttingDown = false;
let heartbeatInterval = null;
let cleanupInterval = null;

/**
 * Cleanup resources and exit gracefully
 */
async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[Worker] Received ${signal}, shutting down gracefully...`);

  try {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }
    if (cleanupInterval) {
      clearInterval(cleanupInterval);
    }

    await pool.query(
      `
      UPDATE worker_heartbeats
      SET status = 'dead',
          last_heartbeat = NOW()
      WHERE worker_id = $1
    `,
      [WORKER_ID],
    );

    console.log("[Worker] Marked as dead in database");

    await pool.end();
    console.log("[Worker] Database connections closed");

    console.log("[Worker] Shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error("[Worker] Error during shutdown:", error);
    process.exit(1);
  }
}

// Register signal handlers
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Handle uncaught errors
process.on("uncaughtException", (error) => {
  console.error("[Worker] Uncaught exception:", error);
  shutdown("uncaughtException");
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("[Worker] Unhandled rejection at:", promise, "reason:", reason);
  shutdown("unhandledRejection");
});

async function start() {
  try {
    console.log(`=`.repeat(60));
    console.log(`TaskFlow Worrker`);
    console.log(`=`.repeat(60));
    console.log(`Worker ID:${WORKER_ID}`);
    console.log(`Process ID:${process.pid}`);

    console.log("=".repeat(60));

    const dbTest = await pool.query("SELECT NOW() as now");
    console.log(`DB connected successfully at ${dbTest.rows[0].now}`);

    heartbeatInterval = startHeartbeat();
    console.log(`Heartbeat started`);
    cleanupInterval = startCleanupInterval();
    console.log(`Cleanup interval started`);

    console.log("=".repeat(60));
    console.log("[Worker] Ready to process jobs");
    console.log("=".repeat(60));

    await workerLoop();
  } catch (error) {
    console.error("[Worker] Fatal error during startup:", error);
    process.exit(1);
  }
}
start();
