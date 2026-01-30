# TaskFlow-Distributed Task Scheduler

TaskFlow
A distributed task scheduler built to handle background jobs reliably at scale. Schedule webhooks to fire at specific times or recurring intervals, with automatic retries and fault tolerance baked in.
What This Solves
Running background tasks in production is harder than it looks. Cron jobs fail silently when servers restart. Single-worker queues become bottlenecks. Jobs get lost when processes crash. TaskFlow fixes these problems by treating job scheduling as a distributed systems problem.
Built this to learn how companies like Temporal and Celery work under the hood.
Features

Precise Scheduling: Jobs execute within 2 seconds of their scheduled time
Distributed Workers: Run 5-10 workers in parallel without duplicate executions
Automatic Retries: Failed jobs retry with exponential backoff (configurable)
Fault Tolerant: Workers can crash mid-job and the system recovers automatically
Recurring Jobs: Set intervals like "every 6 hours" or "daily at 9 AM"
Execution History: Full audit trail of every attempt with response codes and timing


Tech Stack

Backend: Node.js + Express
Database: PostgreSQL (job storage, execution logs)
For locking, We will use PostgreSQL locking for now , redis can also be used for distributed locking



#Architecture
<img width="942" height="483" alt="system design architecture" src="https://github.com/user-attachments/assets/efb46ef8-f393-42a5-94b1-4378e13787d0" />
Note: The architecture diagram is drawn for future scalability considering different failure scenarios.

Workers poll PostgreSQL every second for due jobs. Before executing, they grab a distributed lock in Redis to prevent duplicates. If a worker crashes, the heartbeat mechanism detects it and reassigns orphaned jobs to healthy workers.

