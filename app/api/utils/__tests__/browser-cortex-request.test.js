/** @jest-environment node */
import { browserCortexFields } from "../browser-cortex-request.mjs";
const user = { contextId: "alice" };
test.each([
    {
        query: 'query { rename: sys_entity_update(entityId:"victim", contextId:"bob") { result } }',
    },
    {
        query: 'query ($owner: String = "bob") { sys_get_entities(userId:$owner) { result } }',
    },
    {
        query: 'query { ...F } fragment F on Query { sys_entity_update(contextId:"bob") { result } }',
    },
    {
        query: 'query { sys_model_metadata { result } sys_entity_upsert_personal(userId:"bob") { result } }',
    },
    {
        query: 'query { sys_tool_store_secret(name:"KEY", value:"private") { result } }',
    },
])("rejects identity and private-pathway bypasses: %j", (body) => {
    expect(() => browserCortexFields(body, user)).toThrow();
});
test("resolves aliases and variables for the selected operation", () => {
    const fields = browserCortexFields(
        {
            query: 'query A($id:String!) { a: sys_entity_update(contextId:$id) { result } } query B { sys_get_entities(userId:"bob") { result } }',
            operationName: "A",
            variables: { id: "alice" },
        },
        user,
    );
    expect(fields).toEqual([
        { name: "sys_entity_update", args: { contextId: "alice" } },
    ]);
});

test.each(["sys_read_memory", "sys_save_memory"])(
    "binds %s to the signed-in user and their key",
    (field) => {
        const principal = { contextId: "alice", contextKey: "alice-key" };
        const request = (id, key) => ({
            query: `query($id:String!,$key:String!){ archive: ${field}(contextId:$id,contextKey:$key){result} }`,
            variables: { id, key },
        });
        expect(
            browserCortexFields(request("alice", "alice-key"), principal),
        ).toHaveLength(1);
        expect(() =>
            browserCortexFields(request("bob", "alice-key"), principal),
        ).toThrow();
        expect(() =>
            browserCortexFields(request("alice", "wrong-key"), principal),
        ).toThrow();
    },
);
