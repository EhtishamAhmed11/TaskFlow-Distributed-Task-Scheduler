
import { pool } from "../database/db.connection.js";

export const getStats = async (req, res) => {
    try {
        const statsQuery = `
      SELECT 
        COUNT(*) as total_jobs,
        COUNT(*) FILTER (WHERE status = 'completed') as completed_jobs,
        COUNT(*) FILTER (WHERE status = 'failed') as failed_jobs
      FROM jobs;
    `;

        const executionStatsQuery = `
        SELECT 
            COUNT(*) as total_executions,
            COUNT(*) FILTER (WHERE status = 'success') as success_executions,
            AVG(EXTRACT(EPOCH FROM (completed_at - started_at))) * 1000 as avg_latency_ms,
            COUNT(*) FILTER (WHERE EXTRACT(EPOCH FROM (completed_at - started_at)) < 1.0) as sub_second_executions
        FROM job_executions
        WHERE completed_at IS NOT NULL;
    `;

        const [jobStats, execStats] = await Promise.all([
            pool.query(statsQuery),
            pool.query(executionStatsQuery)
        ]);

        const jobs = jobStats.rows[0];
        const execs = execStats.rows[0];

        const successRate = execs.total_executions > 0
            ? (parseInt(execs.success_executions) / parseInt(execs.total_executions)) * 100
            : 0;

        res.json({
            overview: {
                totalJobs: parseInt(jobs.total_jobs),
                completed: parseInt(jobs.completed_jobs),
                failed: parseInt(jobs.failed_jobs),
                activeWorkers: 0 // Placeholder, requires querying heartbeats
            },
            performance: {
                successRate: parseFloat(successRate.toFixed(2)),
                avgLatencyMs: parseFloat(parseFloat(execs.avg_latency_ms || 0).toFixed(2)),
                subSecondExecutions: parseInt(execs.sub_second_executions),
                totalExecutions: parseInt(execs.total_executions)
            }
        });

    } catch (error) {
        console.error("Error fetching stats:", error);
        res.status(500).json({ error: "Failed to fetch stats" });
    }
};

export const getExecutions = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                je.id,
                j.name,
                je.attempt_number,
                je.status,
                je.started_at,
                je.completed_at,
                je.response_code,
                EXTRACT(EPOCH FROM (je.completed_at - je.started_at)) * 1000 as duration_ms
            FROM job_executions je
            JOIN jobs j ON je.job_id = j.id
            ORDER BY je.started_at DESC
            LIMIT 50
        `);

        res.json(result.rows);
    } catch (error) {
        console.error("Error fetching executions:", error);
        res.status(500).json({ error: "Failed to fetch executions" });
    }
};
