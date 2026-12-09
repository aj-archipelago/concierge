import { hydrateDigestContent } from "../../../../../jobs/digest/content-storage.js";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import {
    mergeDigestEdit,
    updateDigestBlocks,
} from "../../../utils/digest-store.mjs";
import { getCurrentUser } from "../../../utils/auth";

import { NextResponse } from "next/server";
import Digest from "../../../models/digest";
import {
    loadAutomationContext,
    enrichAutomationBlock,
} from "./automation-context.mjs";
import { enqueueBuildDigest } from "./utils";
function isAutomationLinked(block) {
    return Boolean(block?.automationId);
}

async function enrichDigest(digest, ownerId) {
    const blocks = (digest.blocks || []).map((block) => ({
        ...block,
        content: hydrateDigestContent(block.content),
    }));
    if (blocks.length === 0) return digest;

    const { automationsById, latestRunByAutomationId, reportByAutomationId } =
        await loadAutomationContext(blocks, ownerId);

    return {
        ...digest,
        blocks: blocks.map((block) => {
            if (!isAutomationLinked(block)) return block;
            const automationKey = String(block.automationId);
            return enrichAutomationBlock(
                block,
                automationsById.get(automationKey),
                latestRunByAutomationId.get(automationKey),
                reportByAutomationId.get(automationKey),
            );
        }),
    };
}

export async function GET() {
    const user = await getCurrentUser();
    let digest = await Digest.findOne({ owner: user._id });
    if (!digest) {
        // A deterministic ID makes concurrent first reads create one document.
        digest = await Digest.findOneAndUpdate(
            { _id: user._id, owner: user._id },
            { $setOnInsert: { owner: user._id, blocks: [] } },
            { upsert: true, new: true },
        );
        digest = await Digest.findOne({ owner: user._id });
    }
    return NextResponse.json(await enrichDigest(digest.toJSON(), user._id));
}

export async function PATCH(req) {
    const user = await getCurrentUser();
    const { blocks } = await req.json();
    if (!Array.isArray(blocks))
        return NextResponse.json(
            { error: "Blocks must be an array" },
            { status: 400 },
        );
    const requested = blocks.map((block) => ({
        ...block,
        _id: block._id || new mongoose.Types.ObjectId(),
        generationKey: randomUUID(),
    }));
    const needsBuild = new Set();
    let digest = await updateDigestBlocks(user._id, (current) => {
        needsBuild.clear();
        const edited = mergeDigestEdit(current, requested);
        for (const block of edited) {
            const old = current.find(
                (b) => String(b._id) === String(block._id),
            );
            if (
                !block.automationId &&
                (!old || old.prompt !== block.prompt || !block.content)
            )
                needsBuild.add(String(block._id));
        }
        return edited;
    });
    if (!digest)
        return NextResponse.json(
            { error: "Digest not found" },
            { status: 404 },
        );
    for (const id of needsBuild) await enqueueBuildDigest(user._id, id);
    digest = await Digest.findOne({ owner: user._id });
    return NextResponse.json(await enrichDigest(digest.toJSON(), user._id));
}

export const dynamic = "force-dynamic";
