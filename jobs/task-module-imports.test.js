/** @jest-environment node */

import { execFileSync } from "node:child_process";

test.each(["automation-run", "assistant-run", "published-task-run"])(
    "%s loads in the worker's native Node runtime",
    (taskName) => {
        // Jest and Next accept extensionless imports. Workers load these real
        // module graphs lazily in Node when a job arrives, without a bundler.
        // Exit this import-only child after checking exports: task modules also
        // construct queues whose service connections belong to worker lifetime.
        expect(() =>
            execFileSync(
                process.execPath,
                [
                    "--input-type=module",
                    "--eval",
                    `const { default: task } = await import("./jobs/tasks/${taskName}.mjs"); if (typeof task.startRequest !== "function") throw new Error("Missing task handler"); process.exit(0);`,
                ],
                {
                    cwd: process.cwd(),
                    timeout: 15_000,
                    stdio: "pipe",
                    env: {
                        ...process.env,
                        REDIS_CONNECTION_STRING: "redis://127.0.0.1:1",
                    },
                },
            ),
        ).not.toThrow();
    },
);
