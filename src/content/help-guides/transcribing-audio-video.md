---
id: "transcribing-audio-video"
title: "Transcribing Audio & Video"
category: "transcribe"
date: "2026-12-02"
---

## Transcribing Audio & Video

Convert spoken content into text with Concierge's transcription feature.

### Trying the new Transcribe Studio

You can opt in to **Transcribe Studio** right from the **Try the new experience** banner or header toggle on `/video` and switch back to **Classic view** anytime without losing your media, tracks, or edits.

Transcribe Studio brings together:

- **One-step Dropstage** — drop any video or audio file directly onto the stage, paste a public or shortened link or YouTube URL, choose your preferred format (`Subtitles`, `Formatted`, or `Plain text`) and language upfront, or reopen recent transcriptions
- **Adaptive Video & Audio Stage** — dedicated audio waveform player with scrubber and playback speed (`0.75×`–`2×`), keyboard transport shortcuts (`K` / `Space` to play/pause, `J` / `L` to skip ±5s), inline live progress, and one-click alternate-model retry if a job fails
- **Synchronized Transcript Canvas** — live highlighting of the active spoken cue, instant search across long transcripts, one-click switching between **Timed** cues, **Reading** prose, and side-by-side **Compare** mode (for checking translations alongside the original), inline cue editing, and quick export to **SRT**, **VTT**, **plain text**, or **timestamped `.txt`**

### Shortened media links

You can paste a shortened link when it redirects to a public audio or video file. Concierge checks the destination and uses the direct media link for transcription. Signed links must still be valid when transcription starts. If a link has expired or requires sign-in, get a fresh public link or upload the file.

### How to Transcribe

1. Go to **Transcribe** from the sidebar
2. Upload an audio or video file, or paste a URL
3. Select the transcription **model** if more than one is available
4. Select the **language** of the content
5. Choose your output format:
    - **Transcript** — plain text output
    - **Subtitles** — VTT format with timestamps
6. Click **Transcribe** to start

### Model Choice

- **Whisper** is the standard transcription model
- **Gemini** is used for YouTube links and can be selected for regular media
- **MAI Transcribe 1.5** appears when it is enabled for the deployment
- **MAI Transcribe 2** is an optional Azure model for transcripts and subtitles, including word timing and subtitle layout controls. Select it from **Model** to try it; it does not change the deployment’s default model.
- **xAI** and **xAI + Gemini** appear only when they are enabled for the deployment

Applets that transcribe media and do not choose a model use the deployment's configured default transcription model when one is set, which is also the default shown in the Model menu. When no default is configured, applets use xAI + Gemini whenever it is enabled for the deployment, even if the Model menu defaults to Whisper. YouTube links still use Gemini. When an applet asks for word timing, it follows the configured default only if that default is MAI Transcribe 2 or xAI + Gemini; otherwise it uses xAI + Gemini when that is enabled. Which model is the default depends on how your deployment is configured.

Urdu, Punjabi, and Hindi are available as transcription language hints. Roman Urdu, Punjabi, and Hindi are also available when translating transcript text from the Transcribe workflow.

### Background Processing

Transcription runs as a background task:

- Check progress via the **bell icon** in the header
- You'll see a progress bar and estimated time remaining
- You can continue using other features while it processes

### Live Captions and Translation

When Azure realtime audio is enabled, direct audio and video files show a **Live** control on the player. Use it for:

- **Live captions** — streaming source-language transcription while the file plays
- **Live translation** — translated transcript and translated speech in the target language
- **Captions + translation** — source captions and translated text together

Live capture works with browser-capturable direct media files. For YouTube and remote files that cannot be captured by the browser, use the normal background transcription flow.

### Managing Results

- Completed transcriptions appear in your notifications
- Click on a completed notification to view the result
- Download or copy the transcript for further use

Each transcription upload is stored separately, including retries and files with the same name. Find these files in **Files**, under `global/transcriptions`. The original filenames are preserved. If the connection times out, Concierge checks for the completed file for up to two minutes before asking you to retry. Keep the upload dialog open while it confirms the upload.

### Reopening Saved Media

You can transcribe a saved upload again without uploading it a second time. Concierge refreshes access to the file when transcription starts. If the file was removed or you no longer have access, select an available file or upload it again.

If Whisper cannot finish a chunk within its time limit, the task fails and releases the worker. Check the failed task in notifications before retrying.

### Tips

- Clear audio produces better transcriptions
- For multi-language content, select the primary language
- Long files may take several minutes to process

When you ask Concierge to analyze audio or video in chat, include the file or its saved reference. If any requested attachment cannot be loaded, the analysis stops so a partial set of files cannot be mistaken for a complete review. Reattach the missing file, or ask explicitly to review only the available files.

For transcription and subtitle proofreading, specify the time range and ask which intervals were reviewed. Check silent sections and unclear speech against the recording; a fluent answer alone does not establish complete or accurate coverage.

### Dedicated transcription models

When enabled, **Gemini 3.5 Transcribe** and **Scribe v2** appear in the transcription model menu. Both support uploaded audio/video, automatic language detection, Arabic, and word timing for VTT/SRT subtitles. Gemini 3.5 Transcribe is separate from the existing **Gemini** option. YouTube links continue to use Gemini. Neither new model changes your default transcription selection.

Choose word timestamps or a words-per-line layout when subtitle timing matters. Check names, code-switching, and timing before publishing. Availability depends on your deployment; Scribe v2 is an optional trial through Replicate.

### Saved media and temporary failures

Saved media can be transcribed through its current signed link without uploading another copy. MAI retries short rate-limit responses within the existing time limit. Empty files and error pages returned instead of media are rejected with a specific message; invalid audio is not retried automatically. Check or convert the source when the provider rejects its audio.
