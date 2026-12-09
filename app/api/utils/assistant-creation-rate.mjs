import { createHash } from "node:crypto";
import { getRedisConnection } from "./redis.mjs";

// Sliding-hour budget, shared by all assistants and replicas for this user.
// Stable request keys make retries free; Redis time avoids host clock skew.
export const RESERVE_ASSISTANT_CREATION = `
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 3600000)
if redis.call('ZSCORE', KEYS[1], ARGV[1]) then return 1 end
if redis.call('ZCARD', KEYS[1]) >= 24 then return 0 end
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 3600000)
return 1
`;

export async function reserveAssistantCreationRate(userId, requestKey) {
    const hash = (value) =>
        createHash("sha256").update(String(value)).digest("hex");
    const admitted = await getRedisConnection().eval(
        RESERVE_ASSISTANT_CREATION,
        1,
        `assistant-creation:${hash(userId)}`,
        hash(requestKey),
    );
    if (!admitted)
        throw Object.assign(
            new Error(
                "Assistant creation is temporarily limited to 24 per hour for your account. Reuse an existing assistant or try again later.",
            ),
            { status: 429 },
        );
}
