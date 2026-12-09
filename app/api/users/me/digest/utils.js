import { isObjectIdOrHexString } from "mongoose";
import { Queue } from "bullmq";
import { getRedisConnection } from "../../../utils/redis";
import { enqueueDigestBlock } from "../../../utils/digest-dispatch.mjs";

const queueName = "digest-build";

const digestBuild = new Queue(queueName, {
    connection: getRedisConnection(),
});

export async function getJob(jobId) {
    return await digestBuild.getJob(jobId);
}

export async function enqueueBuildDigest(userId, blockId) {
    if (!isObjectIdOrHexString(blockId)) {
        throw new Error("A valid digest block ID is required");
    }
    return enqueueDigestBlock(userId, String(blockId));
}
