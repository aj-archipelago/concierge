import { parse, getOperationAST, Kind, valueFromASTUntyped } from "graphql";

const browserSystemOperations = new Set([
    "sys_entity_agent",
    "sys_get_entities",
    "sys_entity_update",
    "sys_entity_upsert_personal",
    "sys_read_memory",
    "sys_save_memory",
    "sys_model_metadata",
    "sys_tool_mermaid",
]);
const forbidden = (message) =>
    Object.assign(new Error(message), { status: 403 });

// Resolve the selected operation, including literal/default arguments and root
// fragments. Variable names and aliases are not authorization boundaries.
export function browserCortexFields(body, user) {
    let document;
    try {
        document = parse(body.query);
    } catch {
        throw Object.assign(new Error("Invalid GraphQL request"), {
            status: 400,
        });
    }
    const operation = getOperationAST(document, body.operationName);
    if (!operation || operation.operation === "subscription")
        throw forbidden("Unsupported operation");
    const variables = { ...body.variables };
    for (const definition of operation.variableDefinitions || []) {
        const name = definition.variable.name.value;
        if (variables[name] === undefined && definition.defaultValue)
            variables[name] = valueFromASTUntyped(definition.defaultValue);
    }
    const fragments = new Map(
        document.definitions
            .filter((d) => d.kind === Kind.FRAGMENT_DEFINITION)
            .map((d) => [d.name.value, d]),
    );
    const fields = [];
    function collect(selectionSet, seen = new Set()) {
        for (const selection of selectionSet.selections) {
            if (selection.kind === Kind.INLINE_FRAGMENT)
                collect(selection.selectionSet, seen);
            else if (selection.kind === Kind.FRAGMENT_SPREAD) {
                const name = selection.name.value;
                if (seen.has(name) || !fragments.has(name))
                    throw forbidden("Invalid fragment");
                collect(
                    fragments.get(name).selectionSet,
                    new Set([...seen, name]),
                );
            } else if (selection.kind === Kind.FIELD) {
                const name = selection.name.value;
                if (
                    name.startsWith("sys_") &&
                    !browserSystemOperations.has(name)
                )
                    throw forbidden(
                        "Use the authorized API for this operation",
                    );
                if (
                    ["putPathway", "deletePathway"].includes(name) &&
                    user.role !== "admin"
                )
                    throw forbidden("Administrator access required");
                const args = Object.fromEntries(
                    (selection.arguments || []).map((a) => [
                        a.name.value,
                        valueFromASTUntyped(a.value, variables),
                    ]),
                );
                if (["sys_read_memory", "sys_save_memory"].includes(name)) {
                    if (
                        !args.contextId ||
                        (!args.entityId && args.contextId !== user.contextId) ||
                        (args.contextKey || "") !== (user.contextKey || "")
                    )
                        throw forbidden("Memory scope not authorized");
                }
                const identity = [
                    "sys_get_entities",
                    "sys_entity_upsert_personal",
                ].includes(name)
                    ? "userId"
                    : ["sys_entity_update"].includes(name)
                      ? "contextId"
                      : null;
                if (
                    identity &&
                    args[identity] &&
                    args[identity] !== user.contextId
                )
                    throw forbidden("Not authorized for this user");
                // Listing without userId must still receive the principal upstream
                // via the grant. Updates always require explicit matching identity.
                if (identity && !args[identity])
                    throw forbidden("Account context is required");
                fields.push({ name, args });
            }
        }
    }
    collect(operation.selectionSet);
    return fields;
}
