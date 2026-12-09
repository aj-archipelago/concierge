import { NextResponse } from "next/server";
import { publicCompanionConfiguration } from "../../utils/companion.js";

export const dynamic = "force-dynamic";

// Public service discovery for the native app. Contains no account data or keys.
export async function GET() {
    return NextResponse.json(await publicCompanionConfiguration(), {
        headers: { "Cache-Control": "no-store" },
    });
}
