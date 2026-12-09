import { queueAssistantSave, waitForAssistantSave } from "./pendingModelSaves";

test("sending waits for the latest queued assistant save and writes remain ordered", async () => {
    const calls = [];
    let release;
    const first = queueAssistantSave("assistant", async () => {
        calls.push("first");
        await new Promise((r) => {
            release = r;
        });
    });
    const second = queueAssistantSave("assistant", async () => {
        calls.push("second");
    });
    let ready = false;
    const send = waitForAssistantSave("assistant").then(() => {
        ready = true;
    });
    await Promise.resolve();
    expect(calls).toEqual(["first"]);
    expect(ready).toBe(false);
    release();
    await Promise.all([first, second, send]);
    expect(calls).toEqual(["first", "second"]);
    expect(ready).toBe(true);
});
test("failed saves surface to an immediate send and do not block a later retry", async () => {
    const save = queueAssistantSave("failed", async () => {
        throw new Error("save failed");
    });
    const waiting = waitForAssistantSave("failed");
    await expect(save).rejects.toThrow("save failed");
    await expect(waiting).rejects.toThrow("save failed");
    await expect(
        queueAssistantSave("failed", async () => "saved"),
    ).resolves.toBe("saved");
});
