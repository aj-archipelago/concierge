import { requireColleague } from "./colleagues.js";

// Construct once per authenticated request. Never retain this reader across
// requests: permissions, archive status and model preferences must stay fresh.
export function createColleagueReader(user) {
    const reads = new Map();
    return (entityId) => {
        if (!reads.has(entityId)) {
            reads.set(entityId, requireColleague(user, entityId));
        }
        return reads.get(entityId);
    };
}
