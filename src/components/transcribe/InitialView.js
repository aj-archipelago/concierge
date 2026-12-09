"use client";

import PageHeader from "../../layout/PageHeader";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Sparkles, TextIcon, VideoIcon, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import AddTrackDialog from "./AddTrackDialog";
import VideoInput from "./VideoInput";

export default function InitialView({
    onTryNewExperience,
    setAddTrackDialogOpen,
    setSelectedTab,
    addTrackDialogOpen,
    url,
    transcripts,
    addSubtitleTrack,
    apolloClient,
    activeTranscript,
    setVideoInformation,
    updateUserState,
    setUrl,
}) {
    const { t } = useTranslation();
    const [showVideoInput, setShowVideoInput] = useState(false);
    const [bannerDismissed, setBannerDismissed] = useState(false);

    return (
        <>
            <PageHeader
                title={t("Transcription and translation")}
                description={t(
                    "Transcribe and translate video and audio files.",
                )}
            >
                {onTryNewExperience && bannerDismissed ? (
                    <button
                        type="button"
                        onClick={onTryNewExperience}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
                    >
                        <Sparkles className="h-3.5 w-3.5" />
                        {t("Try the new experience")}
                    </button>
                ) : null}
            </PageHeader>
            {onTryNewExperience && !bannerDismissed ? (
                <div
                    data-testid="transcribe-opt-in-banner"
                    className="mb-5 flex flex-col gap-3 rounded-xl border border-sky-200/90 bg-gradient-to-r from-sky-50 via-white to-indigo-50/80 p-4 text-start shadow-sm dark:border-sky-800/70 dark:from-sky-950/50 dark:via-gray-900 dark:to-indigo-950/40 sm:flex-row sm:items-center sm:justify-between"
                >
                    <div className="flex items-start gap-3">
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-300">
                            <Sparkles className="h-4 w-4" />
                        </span>
                        <div className="space-y-0.5">
                            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                                {t("Try the new Transcribe Studio")}
                            </p>
                            <p className="text-xs text-gray-600 dark:text-gray-300">
                                {t(
                                    "A cleaner workspace with drag-and-drop, synced cue highlighting, instant search, and side-by-side translation. Switch back anytime.",
                                )}
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        <button
                            type="button"
                            onClick={onTryNewExperience}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-sky-700"
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            {t("Try the new experience")}
                        </button>
                        <button
                            type="button"
                            onClick={() => setBannerDismissed(true)}
                            aria-label={t("Dismiss")}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            ) : null}
            <h3>{t("How would you like to start?")}</h3>
            <div className="flex gap-4 mt-4">
                <button
                    onClick={() => setShowVideoInput(true)}
                    className="lb-outline-secondary rounded-lg flex justify-center p-6"
                >
                    <div className="text-center flex flex-col gap-2">
                        <div className="flex justify-center">
                            <VideoIcon className="w-12 h-12" />
                        </div>
                        {t("I have a video or audio file")}
                    </div>
                </button>
                <button
                    onClick={() => {
                        setAddTrackDialogOpen(true);
                        setSelectedTab("transcribe");
                    }}
                    className="lb-outline-secondary rounded-lg flex justify-center p-6"
                >
                    <div className="text-center flex flex-col gap-2">
                        <div className="flex justify-center">
                            <TextIcon className="w-12 h-12" />
                        </div>
                        {t("I have a transcript or subtitles")}
                    </div>
                </button>
            </div>
            <AddTrackDialog
                addTrackDialogOpen={addTrackDialogOpen}
                setAddTrackDialogOpen={setAddTrackDialogOpen}
                url={url}
                transcripts={transcripts}
                onAdd={addSubtitleTrack}
                options={["upload", "clipboard"]}
                async={true}
                apolloClient={apolloClient}
                activeTranscript={activeTranscript}
            />
            <Dialog open={showVideoInput} onOpenChange={setShowVideoInput}>
                <DialogContent className="min-w-[80%] max-h-[80%] overflow-auto">
                    <DialogHeader>
                        <DialogTitle>{t("Enter video or audio")}</DialogTitle>
                        <DialogDescription>
                            {t(
                                "You can either enter a URL or upload a video or audio file.",
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    <VideoInput
                        url={url}
                        setUrl={setUrl}
                        setVideoInformation={(videoInfo) => {
                            setVideoInformation(videoInfo);
                            updateUserState({
                                videoInformation: videoInfo,
                                url: videoInfo?.videoUrl || "",
                            });
                            setShowVideoInput(false);
                        }}
                        onCancel={() => setShowVideoInput(false)}
                    />
                </DialogContent>
            </Dialog>
        </>
    );
}
