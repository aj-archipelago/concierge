import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../utils/auth";
import { loadAppletWithAccess } from "../../registry";
import { getAppletDiscussionChatId } from "../../discussions";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
    try {
        const user = await getCurrentUser(false);
        if (!user?._id) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 },
            );
        }
        const { id } = await params;
        if (!Types.ObjectId.isValid(id)) {
            return NextResponse.json(
                { error: "Invalid applet ID" },
                { status: 400 },
            );
        }
        const applet = await loadAppletWithAccess(user, id, {
            requireEditor: true,
        });
        const chatId = await getAppletDiscussionChatId(user, applet);
        return NextResponse.json({ chatId });
    } catch (error) {
        return NextResponse.json(
            {
                error:
                    error.status === 403
                        ? "Forbidden"
                        : "Couldn't open app discussion",
            },
            { status: error.status || 500 },
        );
    }
}
