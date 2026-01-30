
import { fork } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WORKER_COUNT = 5;
const WORKER_PATH = path.resolve(__dirname, "../worker/worker.js");
const workers = [];

console.log(`Starting ${WORKER_COUNT} workers...`);

for (let i = 0; i < WORKER_COUNT; i++) {
    const worker = fork(WORKER_PATH, [], {
        env: { ...process.env, WORKER_ID_SUFFIX: i + 1 },
        stdio: 'inherit' // Pipe output to parent
    });

    workers.push(worker);

    worker.on('exit', (code) => {
        console.log(`Worker ${i + 1} exited with code ${code}`);
    });
}

// Handle shutdown
process.on('SIGINT', () => {
    console.log("Stopping all workers...");
    workers.forEach(w => w.kill());
    process.exit();
});

// Run for a fixed duration then exit (for testing purposes)
// Or keep running. The user asked to "Run Multiple Workers", implying a persistent state or a test run.
// The plan said: "Run ... for ~30-60 seconds".
setTimeout(() => {
    console.log("Test duration ended. Stopping workers...");
    workers.forEach(w => w.kill());
    process.exit(0);
}, 30000); // 30 seconds
