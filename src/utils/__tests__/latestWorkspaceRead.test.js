import { createLatestWorkspaceReader } from "../latestWorkspaceRead";

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}
const response = (text) => ({ ok: true, text: async () => text });

test("a late tool refresh cannot overwrite a newer workspace preview", async () => {
    const first = deferred();
    const fetchImpl = jest
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(response("section removed"));
    const reader = createLatestWorkspaceReader(fetchImpl);
    const display = jest.fn();
    const old = reader.read("chat/tab", "/file", display);
    await reader.read("chat/tab", "/file", display);
    first.resolve(response("old section"));
    await old;
    expect(display.mock.calls).toEqual([["section removed"]]);
    expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetchImpl.mock.calls[1][1].cache).toBe("no-store");
});

test("different chats refresh independently and unmount cancels pending reads", async () => {
    const pending = deferred();
    const reader = createLatestWorkspaceReader(
        jest
            .fn()
            .mockReturnValueOnce(pending.promise)
            .mockResolvedValueOnce(response("other chat")),
    );
    const first = jest.fn(),
        second = jest.fn();
    const old = reader.read("chat-one/tab", "/one", first);
    await reader.read("chat-two/tab", "/two", second);
    reader.cancel();
    pending.resolve(response("closed chat"));
    await old;
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("other chat");
});

test("failed reads preserve the existing preview", async () => {
    const display = jest.fn();
    const reader = createLatestWorkspaceReader(
        jest.fn().mockResolvedValue({ ok: false }),
    );
    await reader.read("chat/tab", "/file", display);
    expect(display).not.toHaveBeenCalled();
});
