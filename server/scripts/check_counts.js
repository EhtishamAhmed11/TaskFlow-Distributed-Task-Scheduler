import { pool } from "../database/db.connection.js";
import { dotenvConnect } from "../dotenv.js";

dotenvConnect();

const check = async () => {
    try {
        const jobs = await pool.query("SELECT status, COUNT(*) FROM jobs GROUP BY status");
        console.log("Job Status Counts:", jobs.rows);
        const execs = await pool.query("SELECT status, COUNT(*) FROM job_executions GROUP BY status");
        console.log("Execution Status Counts:", execs.rows);
    } catch (err) {
        console.error(err);
    } finally {
        await pool.end();
    }
};
check();
