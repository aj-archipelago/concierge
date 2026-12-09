---
id: "working-with-media"
title: "Working with Media Files"
category: "media"
date: "2026-12-08"
---

## Working with Media Files

When asking the assistant to reuse an image or audio clip, you can refer to a file in the current chat or a completed item in your Media library.

The Media section helps you manage files you've uploaded, generated, edited, or reused in chat and applets.

### Uploading Files

- Go to **Media** from the sidebar
- Use **Upload**—the upward-arrow button in the file toolbar, or the labeled button when the library is empty
- Select multiple files in the upload picker to add them in one batch
- Attach videos directly in chat; longer videos may take more time to upload and process
- You can choose any file; unsupported or unsafe files are rejected during upload with an error

### Managing Files

- View your uploaded files in a grid or list layout; Media opens in grid view until you choose another view
- Media opens to the **media** folder and shows files directly in that folder
- Search and filter files by name or type
- File browsers refresh after uploads and periodically while open
- Selecting a folder shows files in that folder; use **All Files** when you want a cross-folder view
- Click a file to preview it
- Select files and use **Move** to enter a folder name or choose an existing folder
- Select files and use **Add Tag** to enter one tag or auto-tag each selected file
- Rename a file from list view by clicking its name, or from grid view by opening the tile menu and choosing **Rename**
- Download or delete files as needed
- ZIP downloads support up to 100 files and 1000 MB per batch. Split larger selections into smaller batches. If downloads are busy, wait a few seconds and try again.
- Delete also removes a media-library entry whose stored file is already gone. If a batch partly fails, successfully deleted items stay removed; retry the items still shown.

### Generating Media

Previously paused media models are available again. Refresh Concierge if you still see **Temporarily unavailable**. Your existing media and saved model settings are preserved; switching models keeps your current prompt and references.

- Use the media generator at the top of the Media page to create images, videos, music, speech, or upscaled media from a prompt or required references
- On desktop, drag the thin divider below the generator to resize it between roughly 10% and two-thirds of the Media page
- Start with a creation tile such as **Create Image** or **Create Video**, choose a model, then follow the staged flow for that model
- The flow is grouped into model-driven stages: choose a variant when the model has multiple input paths, attach or skip references as the model allows, enter prompts or model text inputs, review options, then use **Generate** from the final step
- When the selected model or input path makes the prompt optional, the prompt stage says so and the action changes to **Skip** until you type a prompt
- If generation is blocked on the final step, the status card lists the missing prompt, reference, or option instead of only asking you to complete earlier steps
- On the final step, use **Back** to adjust the same setup, **Start over** to clear the draft, or **Generate** to queue the item directly into the media files area
- Returning to the creation tiles or using **Start over** clears the prompt and attached generation references; switching models inside the same flow keeps the current draft
- Use the prompt-assist button to draft a randomized starter prompt when the prompt box is empty, or to refine your current prompt using the selected model, input path, references, and visible settings
- New generations are saved into the folder you are currently viewing, so they appear there as soon as the pending item is created
- Generation prompts are automatically tagged so new items are easier to find later
- Some generations continue in the background; check notifications or refresh the Media page for updates

### Model Settings and Inputs

- For Seedance 2.5 and Lyria 3.5, choose **Prompt** to start from text with optional references, or choose a reference variant. Variant summaries list required inputs only; optional references remain available in the references stage.
- Choose a creation tile and model to adjust model-specific controls before you generate
- Image and video models may show aspect ratio, image size, duration, resolution, camera, audio, or prompt-optimization controls
- Music models may show duration, output format, sample rate, bitrate, vocal or instrumental controls, and lyrics options
- Speech models may show voices, modes, formats, and other voice controls depending on the selected model
- Upscaling models may require exactly one image or video reference plus model-specific upscale controls
- Longer text fields, such as lyrics, reference transcript, or voice description, appear in the prompts stage when the selected model needs them
- If a model input only applies in a certain mode, change the mode first; the matching field appears automatically
- The staged flow is built from model metadata, so it updates when you switch models, attach files, pick a branch, or change required controls
- The options stage shows the available model settings in one place so the generator uses the values you set before generation

### New model workflows

- **Gemini Omni 1.1 Flash** requires a text prompt. Use up to 10 image references, a start frame with an optional end frame, or one video to edit. Frame inputs cannot be mixed with image references, and video editing cannot use images. Choose aspect ratio and resolution; the model controls duration. This route does not offer video extension.
- **Lyria 3.5** creates music from text and up to 10 images. Choose MP3 or WAV. Availability requires the separate Gemini API key; Vertex credentials alone do not enable it.
- **Seedance 2.5** accepts up to 30 image, 10 video, and 10 audio references. Video references must total at most 30 seconds, and audio references must total at most 30 seconds. Audio needs at least one visual reference. Use either start/end frames or general reference media, not both. Current resolutions are 480p and 720p.
- **LTX 2.5 Fast** supports start/end frames. Clips longer than 10 seconds require 720p or 1080p and 24 or 25 FPS.
  The resolution and frame-rate choices update when you change duration; incompatible selections reset to a supported default.
- **Qwen Image 3 Pro** supports one optional reference image, input-image matching, prompt expansion, and a negative prompt.
- **Nano Banana 3** generates an image from a prompt and accepts up to 14 reference images for editing. Choose 1K, 2K, 4K, or 8K. For a PNG cutout, set **Background** to **transparent**.
- **Seedream 5 Pro** supports up to 10 reference images. Enable **Layer Decomposition** with exactly one image to return a base image and separate layers; the prompt is optional in this mode. Standard generation supports 1K/2K; decomposition also supports 1.5K/auto. All returned files are saved.
  Image-size choices update with Layer Decomposition. Turning it off resets 1.5K/auto to 2K. Standard mode requires a prompt; only Layer Decomposition allows you to skip it.
- **Recraft V4 Styles Pro / SVG** requires either 1–10 style reference images or a **Reusable Style ID**, never both. Results retain the reusable style ID in generation metadata. SVG output remains SVG.
- **ElevenLabs Dubbing v2 (Alpha)** takes one audio file, video file, or **Source URL**. Select the target language (including Arabic dialect options) and voice-cloning strength. No prompt is needed; the result is FLAC audio, not a dubbed video. Only use voices and content you are authorized to dub.
- **MiniMax H3, Lite, and Highspeed** make 4–15 second clips. Use a first frame, a last frame, or both. For character, motion, or sound references, attach up to nine images, three videos (15 seconds total), and three audio clips. Audio needs a reference image or video.
- **Kling 4.0** makes clips up to 30 seconds. Mark keyframes as **Start Frame**, **Middle Frame**, or **End Frame**. **Kling 4.0 Flash** takes a start frame and makes clips up to 20 seconds. To edit a video with either model, choose **Edit First Video** and attach that video first. Subsequent videos guide the edit.
- **Gemini Omni 1.2 Flash** makes 3–15 second clips or edits a video up to 15 seconds long. Choose up to six reference images, or use a start frame and optional end frame. First-to-last-frame clips run up to 10 seconds.
- **GPT Image 2.6 Flare and Sunburst** let you set **Complexity** for composition and **Quality** for rendering detail. Choose GIF to set frame count and timing. SVG tracing takes a text prompt and produces a single image.
- **Ideogram 4.6 Precise Edit** edits the source image. Mark a **Source Image** or use the first non-mask image as the source. In an **Edit Mask**, black pixels mark the area to edit. **Edit Region** accepts `auto`, `none`, or `y_min,x_min,y_max,x_max` in pixels.
- **P-Video 2 Pro Lip Sync** takes one video of a speaker and one audio track. The output ends with the shorter input, up to 60 seconds. You can leave the prompt empty.
- **Gemini 3.8 Flash** is available for chat and image understanding; it is not an image-generation model.

### New model choices

- **Images:** GPT Image 2.5 Sunburst and Flare, Nano Banana 2.1, FLUX 3 Image, and Grok Imagine Image 2.0 support generation and editing. For transparent GPT Image backgrounds, use PNG or WebP.
- **Video:** Wan 3, Kling 3 and Omni, Runway Gen-4.5, P-Video-2 and Pro, and FLUX 3 add generation choices. Grok Imagine Video 1.5 requires a starting image. P-Video-2-Pro resolutions above 768p use upscaling.
- **Video editing:** Runway Aleph 2 takes a 2–30 second video under 16 MB. If you add keyframe images, enter one position per image under **Keyframe Positions**, such as `first, 1.67, last`. Kling Omni offers separate video editing and style/camera reference modes; those modes cannot use 4K or generated audio. Kling Motion Control requires both an image and a video.
- **Speech:** Gemini 3.8 Flash TTS and Flash-Lite TTS are preview choices. Put acting instructions in **Style Instruction**; the prompt is the spoken transcript. For dialogue, set each speaker's name and voice, then write one `Name: words` turn per line. Grok Text to Speech includes Egyptian, Saudi, and Emirati Arabic choices.
- **Restoration:** FLUX Video Upscale starts in **Precise** mode. **Creative** mode can invent detail and change faces. Topaz Dust and Scratch removes surface defects; Topaz Image Colorization adds inferred color. Keep the original when using these on archive or news footage.

### Attaching Reference Files

- Select media items from the grid or list, then use **Add** in the references stage to add every compatible selected item to the matching reference box
- Deselecting files in the grid or list does not remove prompt references; use the references stage to remove attached references
- Selected references appear inside the labeled reference boxes in the staged flow, with a short note explaining what each reference is for
- Use each reference box to review selected files, remove a reference, or change its role when the model supports roles
- Optional reference boxes can be skipped; required boxes must be filled before generation is enabled
- Use the references stage to select matching files below and choose **Add**, or drag a file from the grid or list onto the matching reference box
- Unsupported references stay visible with an inline warning so you can remove them or switch models
- If the selected model needs more references, the generator shows **Attach more references** and disables generation until the requirement is met
- If the selected model only accepts one audio reference, attach exactly one audio file before generating

### Image and Video Workflows

- To edit an image, select one image, choose an image model that accepts references, describe the change, and generate
- To combine images, select multiple images, choose a compatible image model, describe the desired result, and generate
- Some video models accept image references with roles such as **Reference**, **Start Frame**, or **End Frame**; use the references stage to choose the role for each selected file
- When a selected video is used as a **Start Frame**, Concierge captures its last frame and sends that frame to the model
- When a selected video is used as an **End Frame**, Concierge captures its first frame and sends that frame to the model
- For video models that support extension, select a video reference, choose **Extend**, describe what should happen next, and generate
- Veo image references must be JPEG or PNG; other image formats show a warning until you remove them or use a compatible file
- To extend a video with Veo, select only the MP4 video. Remove image references and start/end frames, or remove the video to generate from images.
- Open an image and click or tap the preview to zoom in; click or tap again to return to fit-to-screen

### Music Workflows

- To generate music from text, choose a music model, describe the style, mood, instrumentation, vocals, and structure, then generate
- Add lyrics in the **Lyrics** field when the selected model supports lyrics
- Use instrumental or vocal controls when you want to force an instrumental track or allow vocals
- To use visual context with Lyria, select one image before generating and describe how the image should influence the track
- To create a music cover or transform an existing track, choose a compatible cover model, select one audio item as the input reference, set any available music controls, and generate

### Upscaling Workflows

- To upscale an image, choose an image upscaling model, attach one image reference, confirm the required upscale controls, then generate
- To upscale a video, choose a video upscaling model, attach one video reference, confirm the target resolution or frame-rate controls, then generate
- Upscaling models may not need a text prompt once the required reference is attached; the staged flow shows when the selected inputs are enough

### Speech and Voice Cloning

- For normal speech generation, choose a speech model, enter the words to synthesize in the prompt box, add any delivery direction, and generate
- For voice cloning, choose a cloning-capable speech model such as **QWEN3 TTS**, set the model to clone mode, upload a clean voice clip of the subject speaking, select that audio item as the voice reference, enter the text to speak, then generate
- Use a short, clear reference clip with one speaker and minimal background noise for cloning
- If the model asks for a reference transcript, enter what is spoken in the reference clip in the model input field
- For voice design, switch to the voice-design mode and describe the voice before generating; the generator warns you if the voice description is missing
- Keep only one voice reference selected for cloning models unless the model explicitly allows more

### Reviewing Generated Media

- Open a media item to preview the output, review the prompt and settings, inspect generated outputs, copy the prompt, or copy download links
- Use the play button on an audio or video grid tile to play it in place without opening the preview dialog
- Generated videos may show thumbnails after processing; if a thumbnail is missing, Media refreshes and backfills it when possible
- Audio items can be previewed from the tile or inside the details dialog

If a video preview or an inline audio player cannot load, it shows **Media preview unavailable**. Use **Retry preview** to reload that player. A retry does not regenerate media or restore a deleted file; if it keeps failing, the file may be missing or unsupported by your browser.

### Using Files with AI

- Files uploaded to Media can be referenced in chats and applets
- Upload images for the AI to analyze or describe
- Upload documents for summarization or Q&A

### Tips

- Keep file names descriptive for easier searching
- Large files and generated videos may take time to upload or finish processing
- Files are stored securely in your personal storage space

At the reference step, **Drop or choose** opens a file picker for the required image, video, or audio. You can also drop files from your computer directly onto that reference. Uploaded files are attached up to the model’s reference limit; existing references stay selected. Upload failures appear above the generator so you can retry.

Generated media is saved to your own library. If storage fails after generation, Concierge reports the failure without automatically paying to generate the same item again.

If a Replicate job loses its connection, Concierge checks the original prediction and saves the result when it is still available. You can leave the task running while it reconnects.

### September model additions

- **GPT Image 2.5 Flare and Sunburst** support generation and editing with up to 10 reference images. Choose quality, output format, and the number of images. Transparent backgrounds require PNG or WebP. Large pixel sizes are experimental. GPT Image 2 remains the default and an Azure fallback while the new models are evaluated.
- **Wan 3.0** generates 2–30 second clips from text or one start frame, at 480p, 720p, or 1080p. It does not edit uploaded videos.
- **P-Video-2-Pro** offers speed and quality modes, 5–15 seconds, and 480p or 768p. Assign start and end frames to control the transition.
- **P-Video-2** adds audio input, 720p/1080p, 24/48 FPS, draft previews, and 1–20 seconds. An attached audio track determines duration; the audio toggle controls whether the resulting video includes audio.
- **FLUX 3 (Preview)** uses attached images in order: first frame, intermediate storyboard frames, last frame. Three or more images require an explicit duration. Attach a video instead to continue it; images and continuation video cannot be combined. Draft previews use 720p.
- **Gemini Omni 1.1 Flash** requires a text prompt. Use up to 10 image references, a start frame with an optional end frame, or one video to edit. Frame inputs cannot be mixed with image references, and video editing cannot use images. Choose aspect ratio and resolution; the model controls duration. This route does not offer video extension.
- **MAI-Image-2.6-Flash (Preview)** appears when its Azure deployment is configured. It supports PNG output, one PNG/JPEG edit reference, automatic aspect ratio, and optional web grounding.

Older Omni, Gemini 2.5 Flash Image, Seedance 1/1.5, and Lyria 3 Pro choices are removed from the normal picker when their replacements are available. Existing files and job records remain accessible. Kling 2.5 and Seedream 4/4.5 remain available.

### Saved media and long video jobs

Transcription renews access to saved applet, chat, and media-library files when a job starts. You must still have access to the applet or chat and its file.

For Seedance, attach a reference video before choosing **Edit** or **Extend**. A prompt or image alone cannot be edited or extended as a video. **Generate** still supports a prompt without a video.

Long video jobs remain active while the provider reports progress. A connection interruption can recover the completed result without starting another generation. A stalled provider or the overall time limit can still end a job with an error.

### Slow or declined video generation

If a video fails with a provider rate limit (E003), try again later or choose another video model. You can see the reason in the task notification.

Some video requests, including Seedance, take more than ten minutes. Concierge allows video jobs up to 30 minutes without a progress update, with a 40-minute overall limit. You can leave the Media page and return later.

A Seedance content-filter refusal is different from a timeout. Its filter may reject ordinary scenes as well as restricted content, and it may flag either the references or the generated output. The failure message explains this. Review the prompt and reference files or choose another video model; unchanged requests are not retried automatically. Technical details remain available on the failed item.

When asking the assistant to inspect images, provide the exact file path. Images created in other workspace folders must first be copied into the current chat's `/workspace/files/chats/<chatId>/` folder. An incorrect path no longer selects another image with the same filename.

Large images sent to Claude are resized for analysis; your original file stays unchanged. If an image cannot be prepared, the assistant is told it has not inspected that image and can request a smaller copy.

### Asking an assistant to generate media

Ask for images, video, music, speech, editing, dubbing, or upscaling in chat or as part of a task. You can name a model, give settings such as duration or resolution, and point to reference files. For example: “Use Seedance 2.5 to make a five-second video from this image, with audio, and save it in media/launch.”

Assistants discover the available models and fetch settings for the selected model when needed. Generation runs as an ordinary background job and appears in **Media**, with progress in Tasks. The assistant receives a task receipt and can check it for the saved outputs, then use those files in another generation. A pending receipt means the job is still running. Repeating a status check does not start another generation.

In chat, each generation also gets a live result card in the assistant’s reply. It updates automatically when the job finishes, including after you reopen the conversation. Comparisons keep each model’s results together. Open **Generation details** to inspect the completed tool steps. You can keep chatting while media is being created; the assistant can use the same task receipt to retrieve the result for a follow-up. If generation fails because of a content restriction, timeout, or provider availability, the card explains what you can try next.

For **ElevenLabs v3** speech, the language field accepts a code such as `ar` or `en`, or an English or Arabic language name such as `Arabic` or `العربية`. Regional codes such as `ar-SA` use the base language `ar`. Leaving it blank uses English. The selected language must be supported by the provider.

For P-Video-2 and P-Video-2-Pro, choose **Auto** duration to let the model set the clip length, or select a fixed duration in seconds.

If you ask for the price before generating, the assistant can check the model without starting a job. The model lookup supplies no per-generation price. A completed job links to the output. To confirm a correction, compare it with the input and check the requested destination. The job receipt contains no billing amount.

### Checking generation inputs

The generator checks known input conflicts before queueing and explains what to change. Seedance start/end frames cannot be mixed with reference media. FLUX accepts storyboard images or a continuation video; storyboards with three or more images need a duration. Veo extension requires MP4. Grok Imagine input videos must be at most 8.7 seconds when using the original Grok Imagine Video model; trim longer sources first. Duration checks use available source metadata, so a provider can still reject unreadable media or an unknown container. Provider content restrictions remain in effect.

Use a reference video smaller than 16 MB for Runway Aleph 2. For Veo extension, export the source as a 24 fps MP4. If the generator cannot read a source’s metadata, the provider checks the file at submission.

A completed generation appears in Concierge. If you ask for a prompt for another service, copy that prompt into the named service to start a generation there.

For a whole episode or a package based on several recordings, upload the files in one private chat and tell Concierge what to produce and in what order. Once Concierge gives you a file review task ID, you can close the tab. It saves each completed section and posts the finished package in that chat. Ask for the status or say “continue” there to pick up an interrupted review.
