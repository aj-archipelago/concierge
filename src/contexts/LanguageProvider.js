"use client";

import i18next, { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { languageResources } from "../utils/languageResources";
import { useContext, useEffect } from "react";
import { createContext, useState } from "react";
import dayjs from "dayjs";
import TimeAgo from "javascript-time-ago";
import ar from "javascript-time-ago/locale/ar.json";
import en from "javascript-time-ago/locale/en.json";
import { AuthContext } from "../App";

// create the language context with default selected language
export const LanguageContext = createContext({});

if (typeof document !== "undefined") {
    TimeAgo.addDefaultLocale(document.documentElement.lang === "ar" ? ar : en);
    TimeAgo.addLocale(ar);
    TimeAgo.addLocale(en);
}

// it provides the language context to app
export function LanguageProvider({ savedLanguage, children }) {
    const authContext = useContext(AuthContext);
    const { userState, debouncedUpdateUserState } = authContext || {};
    const [language, setLanguage] = useState(savedLanguage || "en");
    const direction = language === "ar" ? "rtl" : "ltr";
    // Each rendered page needs its own language. The module-level instance
    // starts in English on the server and is shared by concurrent requests.
    const [translations] = useState(() => {
        const instance = createInstance();
        instance.init({
            resources: languageResources,
            lng: savedLanguage || "en",
            fallbackLng: "en",
            interpolation: { escapeValue: false },
            initImmediate: false,
        });
        return instance;
    });
    const [hasMigrated, setHasMigrated] = useState(false);

    // Migrate existing cookie preferences to userState (run once)
    useEffect(() => {
        if (
            !hasMigrated &&
            userState &&
            debouncedUpdateUserState &&
            !userState.preferences?.language &&
            savedLanguage
        ) {
            // Migrate cookie preference to userState
            debouncedUpdateUserState((prev) => ({
                ...prev,
                preferences: {
                    ...prev?.preferences,
                    language: savedLanguage,
                },
            }));
            setHasMigrated(true);
        }
    }, [userState, savedLanguage, hasMigrated, debouncedUpdateUserState]);

    // Initialize language from userState or fall back to savedLanguage (from cookies)
    useEffect(() => {
        if (userState?.preferences?.language) {
            setLanguage(userState.preferences.language);
        } else if (savedLanguage) {
            setLanguage(savedLanguage);
        }
    }, [userState?.preferences?.language, savedLanguage]);

    useEffect(() => {
        translations.changeLanguage(language);
        i18next.changeLanguage(language);
        document.documentElement.lang = language;
        document.documentElement.dir = direction;
        dayjs.locale(language);
    }, [language, direction, translations]);

    const provider = {
        language,
        changeLanguage: (newLanguage) => {
            setLanguage(newLanguage);

            if ("ar" === newLanguage) {
                document.documentElement.dir = "rtl";
            } else {
                document.documentElement.dir = "ltr";
            }

            document.documentElement.lang = newLanguage;
            dayjs.locale(newLanguage);

            i18next.changeLanguage(newLanguage);
            translations.changeLanguage(newLanguage);

            // Update userState for persistence across re-auth
            if (debouncedUpdateUserState) {
                debouncedUpdateUserState((prev) => ({
                    ...prev,
                    preferences: {
                        ...prev?.preferences,
                        language: newLanguage,
                    },
                }));
            }

            // Keep cookie for backward compatibility and SSR
            document.cookie = `i18next=${newLanguage}; path=/`;
        },
        direction,
    };

    return (
        <I18nextProvider i18n={translations}>
            <LanguageContext.Provider value={provider}>
                {children}
            </LanguageContext.Provider>
        </I18nextProvider>
    );
}
