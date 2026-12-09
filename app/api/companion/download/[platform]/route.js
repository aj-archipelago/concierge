import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../utils/auth.js";
import { getConnectorConfiguration } from "../../../utils/connector-configuration.mjs";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
    const user = await getCurrentUser(false);
    if (!user?._id || ["anonymous", "nodb"].includes(user.userId))
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { platform } = await params;
    const key = { mac: "downloadMac", windows: "downloadWindows" }[platform];
    if (!key) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const config = await getConnectorConfiguration("companion");
    let url;
    try {
        url = new URL(config.values[key]);
    } catch {
        /* No published installer. */
    }
    if (!url || url.protocol !== "https:" || url.username || url.password)
        return NextResponse.json(
            { error: "installer_unavailable" },
            { status: 404 },
        );
    // The installer may use a short-lived storage signature. Keep that URL out
    // of public discovery; only an authenticated download receives the redirect.
    return NextResponse.redirect(url, {
        status: 307,
        headers: {
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
        },
    });
}
