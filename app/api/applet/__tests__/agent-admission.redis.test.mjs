import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Redis from "ioredis";
import { createAgentAdmission } from "../agent-admission.js";

test("multiple replicas share user limits, releases are idempotent, and Redis failure blocks new paid work", async () => {
    const directory = await mkdtemp(join(tmpdir(), "sdk-admission-"));
    const socket = join(directory, "redis.sock");
    const server = spawn(
        "redis-server",
        [
            "--port",
            "0",
            "--unixsocket",
            socket,
            "--unixsocketperm",
            "700",
            "--save",
            "",
            "--appendonly",
            "no",
        ],
        { stdio: "ignore" },
    );
    let redis;
    try {
        for (let i = 0; ; i++) {
            try {
                await access(socket);
                break;
            } catch {
                if (i > 100) throw new Error("Redis did not start");
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        redis = new Redis({
            path: socket,
            lazyConnect: true,
            retryStrategy: null,
            commandTimeout: 250,
        });
        redis.on("error", () => {});
        await redis.connect();
        const options = {
            namespace: "sdk-test",
            concurrent: 2,
            perMinute: 3,
            perHour: 3,
        };
        const clients = [
            createAgentAdmission(redis, options),
            createAgentAdmission(redis, options),
        ];
        const results = await Promise.allSettled(
            Array.from({ length: 20 }, (_, i) =>
                clients[i % 2].acquire("user"),
            ),
        );
        const accepted = results.filter(
            (result) => result.status === "fulfilled",
        );
        assert.equal(accepted.length, 2);
        assert(
            results
                .filter((result) => result.status === "rejected")
                .every((result) => result.reason.status === 429),
        );
        await accepted[0].value();
        await accepted[0].value();
        const third = await clients[1].acquire("user");
        await accepted[1].value();
        await third();
        await assert.rejects(clients[0].acquire("user"), { status: 429 });
        const other = await clients[0].acquire("another-user");
        await other();
        redis.disconnect();
        await assert.rejects(clients[0].acquire("user"), { status: 503 });
    } finally {
        redis?.disconnect();
        if (server.exitCode === null) {
            const stopped = once(server, "exit");
            server.kill("SIGTERM");
            await stopped;
        }
        await rm(directory, { recursive: true, force: true });
    }
});
