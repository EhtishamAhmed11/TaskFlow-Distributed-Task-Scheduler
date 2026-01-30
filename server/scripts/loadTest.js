
import { pool } from "../database/db.connection.js";
import { dotenvConnect } from "../dotenv.js";

dotenvConnect();

const BATCH_SIZE = 1000;
const TOTAL_JOBS = 10000;
const USER_ID = 1; // Assuming user with ID 1 exists from seed

const insertBatch = async (batchNum) => {
    const jobs = [];
    for (let i = 0; i < BATCH_SIZE; i++) {
        const jobNum = batchNum * BATCH_SIZE + i;
        jobs.push([
            USER_ID,
            `Load Test Job ${jobNum}`,
            'https://example.com/webhook/test',
            JSON.stringify({ testIndex: jobNum }),
            'one_time',
            new Date(), // Run immediately
            'scheduled'
        ]);
    }

    // Construct query
    // Postgres doesn't have a native bulk insert as clean as some ORMs, but we can do unnest or massive VALUES
    // For simplicity and standard pg, we can use format or just parameterize heavily.
    // Actually, let's just generate the VALUE string placeholders ($1, $2...), ($8, $9...) etc

    const placeholders = jobs.map((_, i) =>
        `($${i * 7 + 1}, $${i * 7 + 2}, $${i * 7 + 3}, $${i * 7 + 4}, $${i * 7 + 5}, $${i * 7 + 6}, $${i * 7 + 7})`
    ).join(', ');

    const flatValues = jobs.flat();

    const query = `
    INSERT INTO jobs (user_id, name, webhook_url, payload, schedule_type, run_at, status)
    VALUES ${placeholders}
  `;

    await pool.query(query, flatValues);
};

const run = async () => {
    console.log(`Starting load test: Inserting ${TOTAL_JOBS} jobs...`);
    const start = Date.now();

    try {
        for (let i = 0; i < TOTAL_JOBS / BATCH_SIZE; i++) {
            await insertBatch(i);
            console.log(`Inserted batch ${i + 1}/${TOTAL_JOBS / BATCH_SIZE}`);
        }
        const duration = (Date.now() - start) / 1000;
        console.log(`Done! Inserted ${TOTAL_JOBS} jobs in ${duration}s`);
    } catch (err) {
        console.error("Error inserting jobs:", err);
    } finally {
        await pool.end();
    }
};

run();
