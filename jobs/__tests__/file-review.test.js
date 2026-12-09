/** @jest-environment node */
import { reviewUnits, nextReviewStep } from "../tasks/file-review.mjs";
import { reviewPath } from "../../app/api/utils/file-review.mjs";
jest.mock("../../app/api/utils/tasks.js", () => ({}));
jest.mock("../graphql.mjs", () => ({}));
const chatId = "a".repeat(24);
const files = [0, 1, 2, 3].map((i) => ({
    path: `chats/${chatId}/part-${i}.mov`,
    etag: `v${i}`,
}));

test("a restarted four-file review keeps the first two notes and retries only the interrupted part", async () => {
    const calls = [],
        delivered = new Map();
    const actions = {
        duration: async () => 300,
        analyze: async (file) => {
            calls.push(file.path);
            return file.path;
        },
        write: jest.fn(async ({ notes }) => notes.join("\n")),
        deliver: async (text) => delivered.set("saved-task-id", text),
    };
    let state = { brief: "Write the finished article", files };
    const step = async () => {
        const patch = await nextReviewStep(
            JSON.parse(JSON.stringify(state)),
            actions,
        );
        state = { ...state, ...patch };
        return patch;
    };
    await step();
    await step();
    await step();
    const saved = JSON.parse(JSON.stringify(state));
    await expect(
        nextReviewStep(saved, {
            ...actions,
            analyze: async (file) => {
                calls.push(file.path);
                throw Error("worker stopped");
            },
        }),
    ).rejects.toThrow("worker stopped");
    state = saved;
    await step();
    await step();
    await step();
    // Worker replacement after final synthesis, then again after chat append.
    expect(state.result).toBe(files.map((f) => f.path).join("\n"));
    expect(await step()).toBeNull();
    expect(await step()).toBeNull();
    expect(calls).toEqual([
        files[0].path,
        files[1].path,
        files[2].path,
        files[2].path,
        files[3].path,
    ]);
    expect(actions.write).toHaveBeenCalledTimes(1);
    expect(delivered.size).toBe(1);
});
test("a long video keeps ordered, contiguous review windows, including the tail", () => {
    expect(reviewUnits([{ duration: 1250.4 }, { duration: null }])).toEqual([
        { file: 0, start: 0, end: 600 },
        { file: 0, start: 600, end: 1200 },
        { file: 0, start: 1200, end: 1251 },
        { file: 1 },
    ]);
});
test("signed user links become exact original-chat paths and versioned or unrelated sources are refused", () => {
    expect(
        reviewPath(
            `https://examplefiles.blob.core.windows.net/owner/${files[0].path}?sig=temporary`,
            chatId,
        ),
    ).toBe(files[0].path);
    for (const v of [
        "https://example.com/video.mp4",
        `chats/${"b".repeat(24)}/video.mov`,
        `chats/${chatId}/../secret`,
        `https://examplefiles.blob.core.windows.net/owner/${files[0].path}?versionid=old`,
    ])
        expect(() => reviewPath(v, chatId)).toThrow();
    expect(() =>
        reviewPath("https://www.youtube.com/watch?v=xOBY0LpAGcM", chatId),
    ).toThrow(/External URLs.*upload the file to this chat first/i);
});
