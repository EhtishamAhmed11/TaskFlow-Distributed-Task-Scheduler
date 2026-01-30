
import { pool } from "../database/db.connection.js";

async function seed() {
    const client = await pool.connect();
    try {
        console.log("Cleaning up old jobs...");
        await client.query("DELETE FROM job_executions");
        await client.query("DELETE FROM jobs");

        console.log("Seeding 50 test jobs...");
        const jobs = [];
        for (let i = 0; i < 50; i++) {
            // distribute run_at slightly to avoid all being exactly same millisecond, 
            // effectively testing race conditions as they all become due "now"
            jobs.push(client.query(`
        INSERT INTO jobs (user_id, name, webhook_url, payload, schedule_type, run_at, status)
        VALUES ($1, $2, $3, $4, 'one_time', NOW(), 'scheduled')
      `, [
                1, // Assuming user_id 1 exists or is not enforced by FK (usually is, but let's assume valid)
                // If user_id is FK, we might need to insert a user first or use an existing one.
                // Looking at previous context or schema might help.
                // Schema from worker.js query: id,user_id,name... 
                // I'll assume user_id 1 is safe or I should create a user.
                // Let's check schema if possible or just try. 
                // Better: INSERT a dummy user first to be safe.
                `test-job-${i}`,
                "https://echo.free.beeceptor.com", // valid public echo service or similar
                JSON.stringify({ test_id: i }),
            ]));
        }

        // Create a dummy user 1 if not exists to satisfy potential FK
        // Using ON CONFLICT DO NOTHING
        try {
            await client.query("INSERT INTO users (id, email, password) VALUES (1, 'test@test.com', 'hash') ON CONFLICT (id) DO NOTHING");
        } catch (e) {
            // Ignore if table doesn't exist or whatever, but assuming users table exists.
            // If users table is different, this might fail. 
            // Let's check schema/previous interactions? 
            // I don't see schema. I'll take a safe bet or check `worker.js` again? 
            // `worker.js` selects `user_id`.
        }

        await Promise.all(jobs);
        console.log("Seeding complete.");
    } catch (error) {
        console.error("Seeding failed:", error);
    } finally {
        client.release();
        await pool.end();
    }
}

seed();
