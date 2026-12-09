import { browserCortexFields } from "../api/utils/browser-cortex-request.mjs";
import { cortexGrantFetch } from "../api/utils/cortex-grants.mjs";
import { getCurrentUser } from "../api/utils/auth.js";
import { withStoragePrincipal } from "../api/utils/storage-grants.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request) {
    try {
        const user = await getCurrentUser(false);
        if (!user?._id)
            return Response.json(
                { error: "Authentication required" },
                { status: 401 },
            );
        const body = await request.text();
        let payload;
        try {
            payload = JSON.parse(body);
        } catch {
            return Response.json({ error: "Invalid request" }, { status: 400 });
        }
        if (!payload || Array.isArray(payload))
            return Response.json(
                { error: "Batch requests are not supported" },
                { status: 400 },
            );
        const fields = browserCortexFields(payload, user);
        for (const { name, args } of fields) {
            if (
                ["sys_read_memory", "sys_save_memory"].includes(name) &&
                args.entityId
            ) {
                const { requireColleague } = await import(
                    "../api/utils/colleagues.js"
                );
                const assistant = await requireColleague(user, args.entityId);
                if (
                    assistant.useMemory === false ||
                    assistant.memoryContextId !== args.contextId
                )
                    return Response.json(
                        { error: "Memory scope not authorized" },
                        { status: 403 },
                    );
            }
        }
        return await withStoragePrincipal(user, async () => {
            const upstream = await cortexGrantFetch(
                process.env.CORTEX_GRAPHQL_API_URL ||
                    "http://localhost:4000/graphql",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body,
                    signal: request.signal,
                    cortexFields: fields,
                },
            );
            return new Response(upstream.body, {
                status: upstream.status,
                headers: { "Content-Type": "application/json" },
            });
        });
    } catch (error) {
        return Response.json(
            { error: error.status ? error.message : "Cortex request failed" },
            { status: error.status || 502 },
        );
    }
}
