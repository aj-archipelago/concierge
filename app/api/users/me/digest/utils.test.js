/** @jest-environment node */
import { Types } from "mongoose";
import { enqueueBuildDigest } from "./utils.js";
import { enqueueDigestBlock } from "../../../utils/digest-dispatch.mjs";

jest.mock("bullmq", () => ({ Queue: jest.fn(() => ({})) }));
jest.mock("../../../utils/redis", () => ({ getRedisConnection: jest.fn() }));
jest.mock("../../../utils/digest-dispatch.mjs", () => ({
    enqueueDigestBlock: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

it.each([undefined, null, "", " ", {}, "not-an-id"])(
    "rejects an invalid block ID before creating a background task: %p",
    async (blockId) => {
        await expect(enqueueBuildDigest("owner", blockId)).rejects.toThrow(
            "A valid digest block ID is required",
        );
        expect(enqueueDigestBlock).not.toHaveBeenCalled();
    },
);

it.each([
    "6ab008e6e41bbdbd668c4b91",
    new Types.ObjectId("6ab008e6e41bbdbd668c4b91"),
])(
    "queues the block ID as the string required by the existing worker: %p",
    async (blockId) => {
        enqueueDigestBlock.mockResolvedValue({ taskId: "task" });
        expect(await enqueueBuildDigest("owner", blockId)).toEqual({
            taskId: "task",
        });
        expect(enqueueDigestBlock).toHaveBeenCalledWith(
            "owner",
            "6ab008e6e41bbdbd668c4b91",
        );
    },
);
