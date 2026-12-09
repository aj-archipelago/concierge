/* eslint-disable testing-library/no-node-access -- Verify hydration retains the server DOM. */
/* eslint-disable testing-library/render-result-naming-convention -- The server renderer returns HTML strings. */
import React, { useContext } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server.node";
import { hydrateRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import i18next from "../../i18n";
import { AuthContext } from "../../App";
import { LanguageContext, LanguageProvider } from "../LanguageProvider";

jest.mock("../../App", () => ({
    AuthContext: require("react").createContext({}),
}));

function Consumer() {
    const { t } = useTranslation();
    const { direction, changeLanguage } = useContext(LanguageContext);
    return (
        <button dir={direction} onClick={() => changeLanguage("en")}>
            {t("assistantsTour.welcomeTitle")}
        </button>
    );
}
const tree = (language, state, update) => (
    <AuthContext.Provider
        value={{ userState: state, debouncedUpdateUserState: update }}
    >
        <LanguageProvider savedLanguage={language}>
            <Consumer />
        </LanguageProvider>
    </AuthContext.Provider>
);

it("renders Arabic and English independently before hydration and preserves the Arabic server content", async () => {
    await i18next.changeLanguage("en");
    const ar = tree("ar"),
        en = tree("en");
    const arabic = renderToString(ar),
        english = renderToString(en);
    expect(arabic).toContain("تعرّف على مساعديك");
    expect(arabic).toContain('dir="rtl"');
    expect(english).toContain("Meet your assistants");
    expect(renderToString(ar)).toBe(arabic);
    expect(i18next.language).toBe("en");
    const container = document.createElement("div");
    container.innerHTML = arabic;
    document.body.append(container);
    const original = container.firstChild;
    const onRecoverableError = jest.fn();
    let root;
    try {
        await act(async () => {
            root = hydrateRoot(container, ar, { onRecoverableError });
        });
        expect(onRecoverableError).not.toHaveBeenCalled();
        expect(container.firstChild).toBe(original);
        expect(document.documentElement.dir).toBe("rtl");
    } finally {
        await act(async () => root?.unmount());
        container.remove();
    }
});

it("restores account language and keeps switching and saved preferences working", () => {
    const update = jest.fn();
    const view = render(tree("en", null, update));
    expect(screen.getByRole("button").textContent).toBe("Meet your assistants");
    view.rerender(
        tree("en", { preferences: { language: "ar", theme: "dark" } }, update),
    );
    expect(screen.getByRole("button").textContent).toBe("تعرّف على مساعديك");
    expect(document.documentElement.dir).toBe("rtl");
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button").textContent).toBe("Meet your assistants");
    expect(document.documentElement.dir).toBe("ltr");
    expect(update.mock.calls[0][0]({ preferences: { theme: "dark" } })).toEqual(
        { preferences: { theme: "dark", language: "en" } },
    );
});
