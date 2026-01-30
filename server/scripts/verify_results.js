
import { pool } from "../database/db.connection.js";

async function verify() {
    try {
        const totalJobsRes = await pool.query("SELECT COUNT(*) FROM jobs");
        const completedJobsRes = await pool.query("SELECT COUNT(*) FROM jobs WHERE status = 'completed'");
        const failedJobsRes = await pool.query("SELECT COUNT(*) FROM jobs WHERE status = 'failed'");

        const duplicateExecutions = await pool.query(`
        SELECT job_id, COUNT(*) 
        FROM job_executions 
        WHERE status = 'success' 
        GROUP BY job_id 
        HAVING COUNT(*) > 1
    `);

        // Latency Metrics
        const latencyStats = await pool.query(`
        SELECT 
            AVG(EXTRACT(EPOCH FROM (completed_at - started_at))) * 1000 as avg_latency_ms,
            COUNT(*) FILTER (WHERE EXTRACT(EPOCH FROM (completed_at - started_at)) < 1.0) as sub_second_count,
            COUNT(*) as total_execs
        FROM job_executions
        WHERE status = 'success'
    `);

        const latStats = latencyStats.rows[0];
        const subSecondPercent = latStats.total_execs > 0 ? (latStats.sub_second_count / latStats.total_execs) * 100 : 0;

        console.log("=== Verification Results ===");
        console.log(`Total Jobs: ${totalJobsRes.rows[0].count}`);
        console.log(`Completed Jobs: ${completedJobsRes.rows[0].count}`);
        console.log(`Failed Jobs: ${failedJobsRes.rows[0].count}`);
        console.log(`Duplicate Success Executions: ${duplicateExecutions.rowCount}`);
        console.log("----------------------------");
        console.log(`Avg Latency: ${parseFloat(latStats.avg_latency_ms).toFixed(2)} ms`);
        console.log(`Sub-second Executions: ${latStats.sub_second_count} (${subSecondPercent.toFixed(1)}%)`);

        if (duplicateExecutions.rowCount > 0) {
            console.error("❌ FAILED: Duplicate executions found!");
            console.table(duplicateExecutions.rows);
        } else {
            console.log("✅ PASSED: No duplicate executions.");
        }

        if (parseInt(completedJobsRes.rows[0].count) + parseInt(failedJobsRes.rows[0].count) === 50) {
            console.log("✅ PASSED: All 50 jobs processed.");
        } else {
            console.log("⚠️  PARTIAL: Not all jobs processed yet.");
        }

    } catch (error) {
        console.error("Verification failed:", error);
    } finally {
        await pool.end();
    }
}

verify();
