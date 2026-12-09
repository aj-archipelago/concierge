import { NextResponse } from "next/server";
import { getCurrentUser } from "../../utils/auth.js";
import { probePublicMediaUrl } from "../../utils/publicMediaUrlValidation.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function POST(request) {
    const user = await getCurrentUser();
    if (!user)
        return NextResponse.json(
            { error: "Authentication required" },
            { status: 401, headers },
        );
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json(
            { error: "Invalid request" },
            { status: 400, headers },
        );
    }
    const result = await probePublicMediaUrl(body?.url, {
        signal: request.signal,
    });
    if (!result.ok)
        return NextResponse.json(
            { error: "MEDIA_SOURCE_UNAVAILABLE" },
            { status: 422, headers },
        );
    return NextResponse.json(
        { url: result.url, contentType: result.contentType },
        { headers },
    );
}
