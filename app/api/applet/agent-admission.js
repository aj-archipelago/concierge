import Redis from "ioredis";
import { createHash, randomUUID } from "node:crypto";
import { widgetGenerationNamespace } from "../utils/widget-generation-coordinator.js";

const CLAIM = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
local minute = tonumber(redis.call('GET', KEYS[2]) or '0')
local hour = tonumber(redis.call('GET', KEYS[3]) or '0')
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return {0, 5} end
if minute >= tonumber(ARGV[3]) then return {0, math.max(1, math.ceil(redis.call('PTTL', KEYS[2])/1000))} end
if hour >= tonumber(ARGV[4]) then return {0, math.max(1, math.ceil(redis.call('PTTL', KEYS[3])/1000))} end
if redis.call('INCR', KEYS[2]) == 1 then redis.call('PEXPIRE', KEYS[2], 60000) end
if redis.call('INCR', KEYS[3]) == 1 then redis.call('PEXPIRE', KEYS[3], 3600000) end
redis.call('ZADD', KEYS[1], now + tonumber(ARGV[5]), ARGV[1])
redis.call('PEXPIRE', KEYS[1], ARGV[5])
return {1, 0}
`;

export function createAgentAdmission(
    redis,
    {
        namespace = `sdk-agent:${widgetGenerationNamespace()}`,
        concurrent = 3,
        perMinute = 12,
        perHour = 60,
        leaseMs = 360000,
    } = {},
) {
    return {
        async acquire(userId) {
            if (!userId)
                throw Object.assign(new Error("Authentication required"), {
                    status: 401,
                });
            const userKey = createHash("sha256")
                .update(String(userId))
                .digest("hex");
            const key = `{${namespace}:${userKey}}`;
            const token = randomUUID();
            let result;
            try {
                result = await redis.eval(
                    CLAIM,
                    3,
                    `${key}:active`,
                    `${key}:minute`,
                    `${key}:hour`,
                    token,
                    concurrent,
                    perMinute,
                    perHour,
                    leaseMs,
                );
            } catch {
                throw Object.assign(
                    new Error(
                        "Agent requests are temporarily unavailable. Please retry shortly.",
                    ),
                    {
                        status: 503,
                        code: "APPLET_SDK_ADMISSION_UNAVAILABLE",
                        retryAfter: 5,
                    },
                );
            }
            if (!Number(result[0]))
                throw Object.assign(
                    new Error(
                        "Too many applet agent requests. Wait before trying again.",
                    ),
                    {
                        status: 429,
                        code: "APPLET_SDK_USER_LIMITED",
                        retryAfter: Number(result[1]),
                    },
                );
            let released = false;
            return async () => {
                if (released) return;
                released = true;
                try {
                    await redis.zrem(`${key}:active`, token);
                } catch {
                    /* Lease expires after the execution deadline. */
                }
            };
        },
    };
}

let admission;
export function getAgentAdmission() {
    if (!admission) {
        const redis = new Redis(
            process.env.REDIS_CONNECTION_STRING || "redis://localhost:6379",
            {
                maxRetriesPerRequest: 0,
                enableOfflineQueue: true,
                connectTimeout: 1000,
                commandTimeout: 500,
                retryStrategy: (times) => Math.min(times * 500, 5000),
            },
        );
        redis.on("error", () => {});
        admission = createAgentAdmission(redis);
    }
    return admission;
}
