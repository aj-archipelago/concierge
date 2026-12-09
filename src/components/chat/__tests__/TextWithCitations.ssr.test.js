/** @jest-environment node */
import React from "react";
import { renderToString } from "react-dom/server.node";
import TextWithCitations from "../TextWithCitations";
import { htmlFragmentToPlainText } from "../../../utils/html.utils";

jest.mock("../useFilePreview", () => ({
    useFilePreview: () => ({}),
    renderFilePreview: () => null,
}));
jest.mock("../../CopyButton", () => () => null);

it.each([undefined, "<p>Saved source &amp; context [1]</p>"])(
    "renders a saved citation on the server without DOMParser (content=%s)",
    (content) => {
        expect(typeof DOMParser).toBe("undefined");
        const view = renderToString(
            <TextWithCitations
                index={1}
                citation={{
                    title: "Saved source",
                    url: "https://example.com/source",
                    content,
                }}
            />,
        );
        expect(view).toContain("<sup>1</sup>");
    },
);

it("keeps source text, entities, Arabic and line breaks while excluding executable markup", () => {
    expect(
        htmlFragmentToPlainText(
            "<p>Source &amp; context\nتفاصيل الخبر</p><script>bad()</script><style>body{}</style>",
        ),
    ).toBe("Source & context\nتفاصيل الخبر");
});
