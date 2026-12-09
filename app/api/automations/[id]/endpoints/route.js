import { getCurrentUser, handleError } from "../../../utils/auth";
import { manageTaskPublication } from "../../../utils/task-publication";

async function handle(request, { params }) {
    try {
        const user = await getCurrentUser(false);
        if (!user?._id)
            return Response.json(
                { error: "Authentication required" },
                { status: 401 },
            );
        const { id } = await params;
        const body = request.method === "GET" ? {} : await request.json();
        return Response.json(
            await manageTaskPublication(user, id, request.method, body),
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        if (error.status)
            return Response.json(
                { error: error.message },
                { status: error.status },
            );
        return handleError(error);
    }
}
export { handle as GET, handle as PUT, handle as DELETE };
