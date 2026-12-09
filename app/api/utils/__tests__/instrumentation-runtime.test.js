/** @jest-environment node */
const mockRegisterNode = jest.fn();
const mockLoadNode = jest.fn();
jest.mock("../../../../instrumentation-node", () => {
    mockLoadNode();
    return { registerNode: mockRegisterNode };
});
const originalRuntime = process.env.NEXT_RUNTIME;
afterEach(() => {
    if (originalRuntime === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = originalRuntime;
    jest.resetModules();
    jest.clearAllMocks();
});
it("never loads native database modules in Edge", async () => {
    process.env.NEXT_RUNTIME = "edge";
    const { register } = await import("../../../../instrumentation");
    await register();
    expect(mockLoadNode).not.toHaveBeenCalled();
    expect(mockRegisterNode).not.toHaveBeenCalled();
});
it("awaits the original Node bootstrap and propagates critical startup failures", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    const { register } = await import("../../../../instrumentation");
    mockRegisterNode.mockRejectedValueOnce(
        new Error("Critical migration failed"),
    );
    await expect(register()).rejects.toThrow("Critical migration failed");
    expect(mockLoadNode).toHaveBeenCalledTimes(1);
    expect(mockRegisterNode).toHaveBeenCalledTimes(1);
});
