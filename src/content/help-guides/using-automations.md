---
id: "using-automations"
title: "Assigning tasks"
category: "automations"
date: "2026-10-20"
---

## Where did Automations go?

Automations are now Tasks. Your schedules, files, reports, sharing and old links still work. Tasks always opens the task desk; Assistants is a separate destination. Filter by All, Needs you, Working, Scheduled, Done or Drafts. Team history has its own pagination within the list.

In the sidebar, the checklist icon opens Tasks and the Wisp icon opens Assistants. A blue dot on Tasks means there are new updates.

## How do I start a task?

Open Tasks → New task. Describe the result, choose an assistant, and leave When set to Now. Start task saves and starts background work. Save draft saves without running. Materials and details holds supporting files, acceptance criteria, a short name, and optional rich-page output. If a start fails after saving, retry the saved draft instead of creating another task.

## Can tasks run later or regularly?

Choose Later for one future run, Repeat for a recurring schedule, or File changes for a supported workspace folder watch. Check the displayed timezone, then Schedule task. File watches only run while the shared workspace is running. Edit a task to fine-tune its schedule or pause future runs. Pausing a schedule does not cancel work already running.

## What needs my attention?

Needs you includes pending questions and work that failed or needs status verification. Open the task or team to see the question, error or current status. Answer in the existing conversation. Never interpret silence as approval or start another team just to check progress. Use live task tools to confirm status.

## How do teams work?

In New task, choose the assistant responsible and optionally let it assemble a team when specialists would help. Team formation is decided during execution, not guaranteed by the checkbox. The coordinator retains responsibility for the result. Open team work to see the brief, pending questions, members, activity and outcomes. Stop a team from its existing team page and confirm its final state; pausing an assistant only stops future scheduled work.

## Where are my results?

Open a task for its latest result, pending question and run history. Existing full-page and run links remain valid. Done shows finished work; a recurring task can be Scheduled even after a completed run. Run on demand describes a manual schedule, not a failed or disabled task. Results follow the task's saved retention and sharing settings.

### Set a schedule

Use **Hourly** for interval-based runs, or **Run on clock time** with minute `0` for the top of each matching hour. **Daily** supports one or more times, such as `06:00` and `18:00`. **Weekly** supports selected weekdays at the same set of times. A task can also watch a workspace folder for changes.

Before the first run, the task has no report yet. Choose **Run now** to start it, or let its schedule start it. The report appears when the work is ready.

### Files and connected services

Add supporting files for reusable inputs, examples, or reference material. Tasks support the same attachment types as chat. A run includes the task instructions and supporting files, plus the latest successful rich-page output when available.

Assistants can use connected services such as Jira, Confluence, Slack, and GitHub. Connect the service from MCP settings first, then mention it in the task instructions. Credentials refresh in the background where supported; if reconnection is needed, reconnect the service and run the task again.

### Reports on Home

Generated reports use a readable layout that fits Concierge, with a separate compact layout for Home. To use your own design, attach a template or reference and describe which parts to follow. Your design instructions take precedence over the default appearance, including a template that should keep the same colors in light and dark mode. Existing reports are not regenerated automatically; run the task again to apply new generation instructions.

Use **Produce HTML output** in the editor for rich reports such as a daily digest. **Open full page** opens the full report. Enable **Show as a widget on the home screen** to see a compact version on Home. Open the widget full screen to read the full report.

Concierge gives the assistant a dedicated output folder for each run. It can publish a report from that folder even if the final reply only contains a summary. You do not need to add file-location instructions to your task prompt. If the run produces no usable report, it is marked as failed and the previous successful report stays available. Working files saved elsewhere are not automatically shown as the report.

Enable **Show as a widget on the home screen** when you want the latest run to appear on Home. Large Home tiles use the widget version; open **full screen** to read the full report. Older runs without a widget version show the full HTML until the automation runs again.

### Waiting and interrupted runs

Automations and Home digest refreshes share a background queue. They may wait when other work is running; each user runs one of these jobs at a time. Your configured schedule and timezone stay the same.

A run has up to 20 minutes once execution starts. If it is interrupted, review its history and any files it created before using **Run now** again. Concierge does not automatically repeat an interrupted agent because it may already have changed files or used a connected service.

New rich reports and Home widgets cite their sources with ordinary links that also work when the HTML is opened separately. Written summaries keep the same citation controls as chat. A report with unresolved citation markers is stopped before its HTML files replace the latest successful output. Existing reports are not regenerated or rewritten.

### If a task fails

After three consecutive scheduled runs reach the runtime limit, the scheduler waits at least six hours from the latest failure before trying again. **Run now** remains available, and a successful run restores the usual schedule.

A failed run shows a short message, with **Technical details** you can expand when troubleshooting. Your task stays saved, and **Run now** starts another attempt. If an earlier report is available, it stays visible and is labelled as the last completed report. Failed attempts remain in **Recent runs**.

When a notification offers **Retry**, it keeps the same run and its saved work. Review any files already created before retrying. The retry may wait for earlier work to finish and counts toward the same task limits. Your schedule is preserved.

## Work across assistants

Ask an assistant to involve other assistants by role: “Have the researcher check the facts and the editor review the style in parallel. Combine their feedback, ask me to approve the draft, then prepare the final document.” The assistant can discover available assistants and send each a request. Independent requests run in parallel; later stages begin after their required replies. Each assistant keeps its own identity, instructions, memory, and tools.

Documents stay in your workspace. Each handoff carries the current stage, a short progress note, and the file paths the next assistant needs. Parallel editors should save separate versions so they do not overwrite each other.

If your input is needed, a notification opens a dedicated chat with the assistant that asked. Discuss the question normally. When the answer is clear, the assistant records your decision and the task resumes with that answer and your conditions. Rejection is passed back too; silence is never approval. A task marked **Waiting for replies** is paused between turns and can remain that way while you are away. Other independent work may continue. You do not need to rerun the task.

Replies from other assistants resume the saved run automatically, including work completed while you were away. **Run now** starts a separate run. Use the existing run's notification when it needs your answer.

## Output retention

Tasks keep the outputs of their latest 30 successful runs by default. The owner can change this in **Edit → Advanced → Output retention**, or choose **Keep all outputs**. Hourly cleanup removes older generated report files and full results, while keeping each run’s date and status in history. Expired reports display **Output expired**.

The current report, instructions, uploaded materials, and outputs saved separately are preserved. Cleanup waits while a task is running or waiting for an answer. Copy a report outside the task’s output folder if you want to keep it permanently. Increasing retention does not restore outputs already removed.

Home keeps the last successful report visible while a refresh runs or if it fails. A notice shows the latest refresh status; the report timestamp continues to show when the displayed report was produced. Full screen opens that same saved report.

If a run cannot initialize its connection, load its task handler, or continue after a worker interruption, it is marked as failed with an error instead of remaining pending or in progress. Check the failed run before choosing **Run now** again.

Large HTML reports are saved as complete files and open through the same report controls. A failed save does not replace the previous published report.

### Publish a Task as an API

Open the Task’s **Share → API** tab, enter a pathway name, select the connections it needs, and choose **Publish Task as API**. Copy the GraphQL call into your integration and use its existing Cortex API credentials. Anyone with access to that API can run the Task. Its schedule can be paused. Set **Output format** in the Task editor for HTML email, JSON, or another response format.

To switch an existing Workspace integration, publish under that Workspace’s exact pathway name in your account. **Unpublish** restores the original handler. The API run uses the assigned Assistant’s instructions, skills, attached materials, Task files, and the selected hosted connectors. For long jobs, supply a random UUID v4 as `taskRequestId` and use `waitForTask: false`. Repeat the same call with the same ID and inputs until `resultData` reports completion.

An Assistant owner can attach authenticated services under **Assistants → Materials → Task connections**. Anyone who can run that Assistant in a Task can use the attached accounts. Manual and scheduled Tasks with attached connections use those services in an isolated run. Publishing shows which Assistant connections will be available to API callers. Removing a binding revokes it for future runs.
