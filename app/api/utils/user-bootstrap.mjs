import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import User from "../models/user.mjs";

export class UserBootstrapError extends Error {
    constructor(message, options) {
        super(message, options);
        this.name = "UserBootstrapError";
    }
}

// Initialize only missing identifiers. A full document save would validate
// unrelated legacy data, and a losing request must return the persisted key.
export async function initializeUserContext(user) {
    if (typeof window !== "undefined" || (user.contextId && user.contextKey))
        return user;

    try {
        // Read the stored document before repairing a stale or partial caller.
        // CSFLE forbids value comparisons on the randomly encrypted contextKey.
        let stored = await User.findById(user._id);
        for (let attempt = 0; stored && attempt < 3; attempt++) {
            if (stored.contextId && stored.contextKey) return stored;
            const filter = { _id: stored._id, __v: stored.__v ?? null };
            const changes = { __v: (stored.__v ?? 0) + 1 };
            if (!stored.contextId) {
                // Older web replicas can initialize this unencrypted ID independently.
                filter.contextId = { $in: [null, ""] };
                changes.contextId = uuidv4();
            }
            if (!stored.contextKey)
                changes.contextKey = crypto.randomBytes(32).toString("hex");
            const initialized = await User.findOneAndUpdate(
                filter,
                { $set: changes },
                { new: true, runValidators: true },
            );
            if (initialized) return initialized;
            stored = await User.findById(user._id);
        }
        if (stored?.contextId && stored.contextKey) return stored;
        throw new UserBootstrapError(
            "User context initialization could not be persisted",
        );
    } catch (cause) {
        if (cause instanceof UserBootstrapError) throw cause;
        throw new UserBootstrapError("User context initialization failed", {
            cause,
        });
    }
}
