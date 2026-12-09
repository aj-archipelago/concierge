/** @jest-environment node */
import { POST } from "./route";
import { cortexGrantFetch } from "../api/utils/cortex-grants.mjs";
import { getCurrentUser } from "../api/utils/auth.js";
import { withStoragePrincipal } from "../api/utils/storage-grants.mjs";
jest.mock("../api/utils/auth.js", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../api/utils/cortex-grants.mjs", () => ({
    cortexGrantFetch: jest.fn(),
}));
jest.mock("../api/utils/storage-grants.mjs", () => ({
    withStoragePrincipal: jest.fn((_user, action) => action()),
}));
const request = (body) =>
    new Request("http://localhost/graphql", {
        method: "POST",
        body: JSON.stringify(body),
    });
beforeEach(() => {
    jest.clearAllMocks();
    getCurrentUser.mockResolvedValue({ _id: "owner", contextId: "alice" });
    cortexGrantFetch.mockResolvedValue(Response.json({ data: {} }));
});
it.each([
    {
        query: 'query { x: sys_entity_update(entityId:"victim", contextId:"bob") { result } }',
    },
    {
        query: 'query ($id:String = "bob") { ...F } fragment F on Query { sys_get_entities(userId:$id) { result } }',
    },
    {
        query: 'query { sys_model_metadata { result } sys_tool_store_secret(name:"KEY", value:"private") { result } }',
    },
])("rejects forged and private operations before forwarding", async (body) => {
    expect((await POST(request(body))).status).toBe(403);
    expect(cortexGrantFetch).not.toHaveBeenCalled();
});
it("uses selected literal arguments for grants under the signed-in principal", async () => {
    const body = {
        query: 'query { x: sys_entity_update(entityId:"mine", contextId:"alice") { result } }',
    };
    expect((await POST(request(body))).status).toBe(200);
    expect(withStoragePrincipal).toHaveBeenCalledWith(
        { _id: "owner", contextId: "alice" },
        expect.any(Function),
    );
    expect(cortexGrantFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
            cortexFields: [
                {
                    name: "sys_entity_update",
                    args: { entityId: "mine", contextId: "alice" },
                },
            ],
        }),
    );
});

jest.mock("../api/utils/colleagues.js", () => ({
    requireColleague: jest.fn(),
}));
it("checks the selected assistant's live memory scope before forwarding", async () => {
    const { createHash } = require("node:crypto");
    const { requireColleague } = require("../api/utils/colleagues.js");
    const id =
        "entity-memory-" +
        createHash("sha256")
            .update(JSON.stringify(["alice", "desk"]))
            .digest("hex");
    const body = {
        query: 'query($id:String!){ x:sys_read_memory(entityId:"desk",contextId:$id){result}}',
        variables: { id },
    };
    for (const config of [
        { memoryContextId: "wrong" },
        { useMemory: false, memoryContextId: id },
    ]) {
        requireColleague.mockResolvedValue(config);
        expect((await POST(request(body))).status).toBe(403);
        expect(cortexGrantFetch).not.toHaveBeenCalled();
    }
    requireColleague.mockResolvedValue({
        memoryContextId: id,
        useMemory: true,
    });
    expect((await POST(request(body))).status).toBe(200);
    expect(cortexGrantFetch).toHaveBeenCalledTimes(1);
});
