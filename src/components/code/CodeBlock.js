import React from "react";
import { HighlightJS } from "highlight.js";
import { useTranslation } from "react-i18next";
import CopyButton from "../CopyButton";

const CodeBlock = ({ code, language }) => {
    const { t } = useTranslation();
    function downloadJson() {
        const url = URL.createObjectURL(
            new Blob([code], { type: "application/json;charset=utf-8" }),
        );
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "data.json";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    let highlightedCode = "";
    const trimmedCode = code?.trim() || "";

    if (language && HighlightJS.getLanguage(language)) {
        highlightedCode = HighlightJS.highlight(trimmedCode, {
            language: language,
        }).value;
    } else {
        highlightedCode = HighlightJS.highlightAuto(trimmedCode).value;
    }

    return (
        <div className="code-block py-3 mobile-overflow-safe">
            {language}
            {language?.toLowerCase() === "json" && (
                <button
                    type="button"
                    onClick={downloadJson}
                    className="ms-3 rounded px-2 py-1 text-sm underline focus-visible:ring-2"
                >
                    {t("Download as .json")}
                </button>
            )}
            <div style={{ position: "relative" }}>
                <CopyButton item={code} />
            </div>
            <pre className="mobile-overflow-safe">
                <code
                    className="hljs mobile-text-wrap"
                    dangerouslySetInnerHTML={{ __html: highlightedCode }}
                />
            </pre>
        </div>
    );
};

export default CodeBlock;
