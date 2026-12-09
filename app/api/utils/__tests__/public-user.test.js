/** @jest-environment node */
import { publicUser } from "../public-user.js";
const user = {
    _id: "alice",
    name: "Alice",
    contextKey: "memory-key",
    previousContextKey: "old-key",
    futurePrivateField: "hidden",
    mcpOAuthPending: { verifier: "hidden" },
    mcpServers: {
        example: {
            name: "Example",
            url: "https://example.test",
            headers: { Authorization: "Bearer secret" },
            refreshToken: "refresh-secret",
            botToken: "bot-secret",
        },
    },
};
test("self DTO retains current memory access and sanitizes all credential material", () => {
    const result = publicUser(user);
    expect(result.contextKey).toBe("memory-key");
    expect(result.mcpServers.example.hasAuth).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/secret|hidden|old-key/);
});
test("admin DTO excludes other users' keys and connection records", () => {
    expect(publicUser(user, { admin: true })).toEqual({
        _id: "alice",
        name: "Alice",
    });
});
