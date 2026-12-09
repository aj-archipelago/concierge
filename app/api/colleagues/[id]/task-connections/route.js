import { getCurrentUser } from "../../../utils/auth.js";
import { manageAssistantTaskConnections } from "../../../utils/assistant-task-connections.js";

async function handle(request, { params }) {
    try {
        const user = await getCurrentUser(false);
        if (!user?._id)
            return Response.json({ error: "Unauthorized" }, { status: 401 });
        const body = request.method === "GET" ? {} : await request.json();
        return Response.json(
            await manageAssistantTaskConnections(
                user,
                (await params).id,
                request.method,
                body.connectorKeys,
            ),
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return Response.json(
            {
                error: error.status
                    ? error.message
                    : "Assistant connections unavailable",
            },
            { status: error.status || 503 },
        );
    }
}
export { handle as GET, handle as PUT };
