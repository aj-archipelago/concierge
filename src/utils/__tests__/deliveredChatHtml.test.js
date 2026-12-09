import { deliveredChatHtmlPath } from "../deliveredChatHtml";
const id = "a".repeat(24);
const path = `/workspace/files/chats/${id}/Field brief.html`;
const url = `https://examplefiles.blob.core.windows.net/files/chats/${id}/Field%20brief.html?sig=test`;
test("opens a saved HTML link from the final answer in its own chat", () => {
    expect(
        deliveredChatHtmlPath(
            [JSON.stringify({ type: "text", text: `[Preview](${url})` })],
            id,
        ),
    ).toBe(path);
    expect(deliveredChatHtmlPath(`[Preview](<${path}>)`, id)).toBe(path);
});
test.each([
    `[Download](${url} "Download only")`,
    `\`[Example](${url})\``,
    `[Source](${url.replace("examplefiles.blob.core.windows.net", "example.org")})`,
    `[Another conversation](${url.replace(id, "b".repeat(24))})`,
    JSON.stringify({ type: "thinking", text: `[Preview](${url})` }),
])("ignores non-deliveries", (text) =>
    expect(deliveredChatHtmlPath(text, id)).toBeNull(),
);
