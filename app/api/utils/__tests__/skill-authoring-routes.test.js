/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Skill from "../../models/skill.js";
import { POST } from "../../skills/route.js";
import { PUT, GET } from "../../skills/[name]/route.js";
import { getCurrentUser } from "../auth";
import {
    uploadBufferToMediaService,
    readBlobContent,
    listSkillFiles,
} from "../media-service-utils";
jest.mock("../auth", () => ({
    getCurrentUser: jest.fn(),
    handleError: (error) =>
        Response.json({ error: error.message }, { status: 500 }),
}));
jest.mock("../media-service-utils", () => ({
    uploadBufferToMediaService: jest.fn(),
    hashBuffer: jest.fn(async () => "hash"),
    readBlobContent: jest.fn(),
    listSkillFiles: jest.fn(),
    deleteMediaFile: jest.fn(),
}));
let mongo;
const request = (body) =>
    new Request("http://localhost/api/skills", {
        method: "POST",
        body: JSON.stringify(body),
    });
const body = {
    name: "privacy",
    description: "Reviews policies",
    content: "Check retention",
};
beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(mongo.getUri());
    await Skill.init();
}, 60000);
afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
});
beforeEach(async () => {
    jest.clearAllMocks();
    await Skill.deleteMany({});
    getCurrentUser.mockResolvedValue({
        userId: "alice",
        contextId: "alice-context",
    });
    uploadBufferToMediaService.mockResolvedValue({ success: true });
    readBlobContent.mockResolvedValue("Check retention");
    listSkillFiles.mockResolvedValue([]);
});
it("duplicate or concurrent creates cannot overwrite an existing personal skill", async () => {
    const results = await Promise.all([
        POST(request(body)),
        POST(request({ ...body, content: "overwrite" })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(uploadBufferToMediaService).toHaveBeenCalledTimes(1);
    uploadBufferToMediaService.mockResolvedValue({ error: "offline" });
    expect((await POST(request(body))).status).toBe(409);
    expect(
        await Skill.countDocuments({ userId: "alice", name: "privacy" }),
    ).toBe(1);
});
it("built-in names are reserved in the direct API too", async () => {
    expect((await POST(request({ ...body, name: "applets" }))).status).toBe(
        403,
    );
    expect(
        (
            await PUT(request({ content: "override" }), {
                params: { name: "articles" },
            })
        ).status,
    ).toBe(403);
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
});
it("isolates personal skills by executing account and reports unavailable content as a failure", async () => {
    await POST(request(body));
    getCurrentUser.mockResolvedValue({
        userId: "bob",
        contextId: "bob-context",
    });
    expect(
        (await GET(request({}), { params: { name: "privacy" } })).status,
    ).toBe(404);
    getCurrentUser.mockResolvedValue({
        userId: "alice",
        contextId: "alice-context",
    });
    readBlobContent.mockResolvedValue(null);
    expect(
        (await GET(request({}), { params: { name: "privacy" } })).status,
    ).toBe(503);
});

it("preserves a personal skill when extending its description cannot read the current source", async () => {
    await POST(request(body));
    uploadBufferToMediaService.mockClear();
    readBlobContent.mockResolvedValue(null);
    const response = await PUT(request({ description: "A".repeat(501) }), {
        params: { name: "privacy" },
    });
    expect(response.status).toBe(503);
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
    expect(
        (await Skill.findOne({ userId: "alice", name: "privacy" }).lean())
            .description,
    ).toBe(body.description);
});
