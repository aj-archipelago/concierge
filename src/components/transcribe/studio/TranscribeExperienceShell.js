"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "../../../App";
import VideoPage from "../VideoPage";
import TranscribeStudio from "./TranscribeStudio";
import { readStoredExperience, writeStoredExperience } from "./studioUtils";
import {
    trackTranscribeExperienceSwitched,
    trackTranscribeExperienceViewed,
} from "./studioAnalytics";

function readExperienceQueryParam() {
    if (typeof window === "undefined") return null;
    try {
        const value = new URLSearchParams(window.location.search).get(
            "experience",
        );
        return value === "studio" || value === "classic" ? value : null;
    } catch {
        return null;
    }
}

export default function TranscribeExperienceShell() {
    const { userState, debouncedUpdateUserState, updateUserStateNow } =
        useContext(AuthContext) || {};

    const [initialSelection] = useState(() => {
        const fromQuery = readExperienceQueryParam();
        if (fromQuery) return { mode: fromQuery, source: "query" };
        const fromState = userState?.transcribeExperience;
        if (fromState === "studio" || fromState === "classic") {
            return { mode: fromState, source: "persisted" };
        }
        const fromStorage = readStoredExperience();
        if (fromStorage === "studio" || fromStorage === "classic") {
            return { mode: fromStorage, source: "persisted" };
        }
        return { mode: "classic", source: "default" };
    });
    const [experience, setExperience] = useState(initialSelection.mode);
    const [hasExplicitChoice, setHasExplicitChoice] = useState(
        () => initialSelection.source === "query",
    );
    const hasTrackedViewRef = useRef(false);

    // Track initial experience view once per mount for Amplitude adoption metrics
    useEffect(() => {
        if (hasTrackedViewRef.current) return;
        hasTrackedViewRef.current = true;
        trackTranscribeExperienceViewed({
            experience: initialSelection.mode,
            source: initialSelection.source,
        });
    }, [initialSelection.mode, initialSelection.source]);

    // Sync from cross-device userState when it finishes loading (unless user explicitly clicked or used ?experience=)
    useEffect(() => {
        if (hasExplicitChoice) return;
        const persisted = userState?.transcribeExperience;
        if (persisted === "studio" || persisted === "classic") {
            setExperience(persisted);
            writeStoredExperience(persisted);
        }
    }, [userState?.transcribeExperience, hasExplicitChoice]);

    const selectExperience = useCallback(
        (nextMode) => {
            if (nextMode !== "studio" && nextMode !== "classic") return;
            const prevMode = experience;
            setHasExplicitChoice(true);
            setExperience(nextMode);
            writeStoredExperience(nextMode);
            const updater = updateUserStateNow || debouncedUpdateUserState;
            updater?.({ transcribeExperience: nextMode });
            trackTranscribeExperienceSwitched({
                fromExperience: prevMode,
                toExperience: nextMode,
            });
        },
        [experience, debouncedUpdateUserState, updateUserStateNow],
    );

    if (experience === "studio") {
        return (
            <TranscribeStudio
                onSwitchToClassic={() => selectExperience("classic")}
            />
        );
    }

    return <VideoPage onTryNewExperience={() => selectExperience("studio")} />;
}
