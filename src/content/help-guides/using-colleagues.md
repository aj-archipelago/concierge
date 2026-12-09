---
id: using-colleagues
title: Working with AI assistants
category: productivity
date: "2026-11-18"
---

## A quick introduction

On your first visit to **Assistants**, a short invitation offers **Take a tour**. It explains your personal assistant, specialists, Tasks, and how to follow or stop team work. Dismiss it when you are ready; **Take a tour** stays in the header. Completion and dismissal are saved for your account. Your existing chats, personal memory, files, and preferences are retained.

The job card in chat opens on the newest team. Select another title to check an earlier assignment. If a team failed, use **Continue from saved work** on its card to continue with the files and replies it already has.

## Which assistant is mine?

Organization-provided specialists appear only for their assigned audience. Existing users keep their access and chats when a specialist is removed from general discovery.

Your personal assistant is marked Your assistant. Specialists have a role and a short ID to distinguish similar names. Open an assistant to Chat or Assign task. Your preferences shows model, thinking and memory learning. Choose Save changes and wait for Changes saved; Discard restores saved preferences. These settings apply to you even for a shared assistant. Role, Materials and Memory sections appear when useful controls or content are available. Owners can pause or archive under Manage assistant. Use Manage your connections for account access. An assistant's separate memory does not mean its workspace credentials are isolated.

## How do teams work?

In New task, choose the assistant responsible and optionally let it assemble a team when specialists would help. Team formation is decided during execution, not guaranteed by the checkbox. The coordinator retains responsibility for the result. Open team work to see the brief, pending questions, members, activity and outcomes. Stop a team from its existing team page and confirm its final state; pausing an assistant only stops future scheduled work.

## What can an assistant access?

Review profile → Capabilities for connections and Secrets. Enter credentials in the Secrets form, not chat. Assistants share your workspace and its environment secrets; folders are not credential isolation. Google Drive follows selected files and per-assistant access settings. Disconnect or revoke a connection in profile settings; deleting a secret does not erase prior chat or external copies. Static help cannot confirm live access. Background work cannot use browser-only controls and may need your answer to continue.

## Starting a conversation

On a new, empty chat, the assistant may open the conversation after three seconds of inactivity in the visible, focused tab. The opening is generated using their identity, selected model, and available memory. Typing, pasting, dictation, or starting an upload leaves the first turn to you, even if you later clear the draft. Pointer activity delays the opening, and returning from another tab gives you a fresh grace period. If you start interacting while the assistant is composing the opening, it is discarded quietly. Existing conversations do not receive these openings.

When you start a new app discussion with **Discuss with agent**, the opening also uses the app's name and whether you are viewing its full page or Home widget. The assistant asks what you would like to change; it waits for your request before editing.

Every assistant, including shared specialists available to you, uses an animated Wisp. Each has a consistent individual shade; created assistants use a variation of their chosen color. The same color follows them through the assistant list, detail panel, and chat selector.

## Choose options and memory

Your personal assistant has a polished gold Wisp, reserved for that identity. It appears first in the default directory view. Select any assistant and use **Your preferences** to choose its model, reasoning effort, and whether it can learn and save memories. On your personal assistant, you can also toggle **Consult other assistants automatically** — turn it off if you only want other assistants or teams involved when you explicitly ask (or ask your assistant in chat to change this preference for you). Select **Save changes** and wait for **Changes saved** before leaving. **Discard** restores your saved choices. If saving fails, your draft remains available to retry. These choices apply to your chats and tasks with that assistant. For shared specialists, these are your own preferences; their owner still manages their identity and tools.

Click **Powered by** in the footer to change the model for the assistant selected in Assistants or the current chat. Elsewhere, it selects your personal assistant's model. Assistant settings now live here instead of the Personalization dialog.

Open **Memory** to inspect or edit the selected assistant's memories. Your personal assistant keeps its existing memory. Each other assistant starts with separate self, directive, topic, context, and user-fact memory. Nothing is copied from your personal assistant or another assistant. Shared specialists also have separate memory for each user. Disabling learning prevents automatic memory updates and memory-tool writes; existing memories remain available for reading.

Corrections and requests to forget target individual notes. If another chat changes memory while the editor is open, reopen it before saving. Older unstructured notes can be edited and backed up in their original form. Downloaded backups are encrypted with your account key. Use the same account key to restore them. Older JSON backups still import.

Shared workspace files remain accessible to your assistants. Existing conversations retain anything already said in them. Memory separation does not hide shared files or remove facts from old conversations.

## Assign tasks

Choose **Assign task**, describe the work, and select a schedule. Each task keeps its history, supporting files, reports, sharing, and Home widgets. To assign an existing task, open its editor and change **Assistant**. Existing tasks keep using your personal assistant until you assign them.

In the task's Schedule tab, **When files change** watches a folder such as `/workspace/inbox`. Enable the task in Overview and save. The first observation establishes a baseline. Subsequent changes must appear unchanged on two checks before starting a run. Checks happen about once a minute while the workspace is running. Monitoring does not wake an idle container. Hidden files, symlinks, dependency folders, cloud mounts, and folders over 5,000 files are excluded or rejected. Choose a dedicated input folder and save outputs elsewhere to avoid triggering the task again.

## Work together and get updates

Your assistants share your personal workspace container and the same files and installed tools. Each has a stable directory for notes and working files. These directories organize work; they are not private boundaries between assistants. Give different assistants separate output paths when their work overlaps. Workspace resets and secrets are managed through your personal assistant.

Every assistant—your personal assistant, assistants you create, and shared specialists available to you—can send results and requests for help to your notification inbox. Messages go only to the user they are working for. Each inbox message shows their miniature Wisp, name, and message. Click anywhere on the message to open its destination: a private chat by default, or a result, applet, or web page when the assistant supplies a link. For example, ask: “Notify me when the report is ready, and link the notification to the report.” Messages sent during chat are delivered before the assistant confirms success, and the inbox refreshes when the reply finishes. Background notifications appear on the next inbox refresh. A task that needs your input can send a question to your notifications. Open it to discuss the question in the existing private job conversation. Once your answer is clear, the assistant records it and the background task continues automatically, usually within a minute. The task can wait immediately or keep doing independent work first. Opening or closing the chat does not answer the question.

Under **Manage assistant**, **Pause tasks** prevents new runs while keeping chat available. Work already running can finish. **Archive assistant** keeps their chats, files, and task records and stops new work. Select **Show archived** in Assistants, open the assistant, then **Make available**, to restore them.

## Ask assistants to manage their work

You can ask an assistant to read or change their own name, instructions, portrait, availability, model, reasoning effort, or memory-learning setting. Changes take effect on the next turn or task run. Shared specialists keep their owner's identity settings; your model and memory preferences remain yours.

Ask them to create, list, read, reschedule, run, or delete their tasks and inspect past runs. For example: “Every weekday at 8, review the files in our inbox and send me a summary.” Tasks created in that conversation stay assigned to that assistant. They can use the same tools during a scheduled run, without an open browser. Their task tools work on your tasks assigned to them; use the editor to reassign work between assistants.

Opening a task before its first run shows **Waiting for the first run**, with **Run now** and **Edit** actions. Once it runs, the page shows its status or result.

Use **Close (×)** or **Escape** to dismiss the task or assistant form. Browser **Back** also closes it and returns to the previous view. On phones, header actions use icons with the same functions as their desktop buttons.

## Work across assistants

Ask an assistant to involve other assistants by role: “Have the researcher check the facts and the editor review the style in parallel. Combine their feedback, ask me to approve the draft, then prepare the final document.” The assistant can discover available assistants and send each a request. Independent requests run in parallel; later stages begin after their required replies. Each assistant keeps its own identity, instructions, memory, and tools.

Documents stay in your workspace. Each handoff carries the current stage, a short progress note, and the file paths the next assistant needs. Parallel editors should save separate versions so they do not overwrite each other.

If your input is needed, the notification returns to the existing job conversation with the coordinator. Discuss the question normally. When the answer is clear, the assistant records your decision and the task resumes with that answer and your conditions. Rejection is passed back too; silence is never approval. A task marked **Waiting for replies** is paused between turns and can remain that way while you are away. Other independent work may continue. You do not need to rerun the task.

Ask “What are you waiting for?” to get the assistant’s current task status, including who has replied and who is still working. Status questions do not start new assignments. Assistants also check their own active and recent assignments before repeating work; if two requests appear to cover the same thing, they can return a clarification to the sender.

Team jobs appear as one card in Notifications. Open the card for the team page, **Answer in chat** to respond, or **View results** for completed work. The team page holds individual requests, reviews, and the confirmed **Stop job** action. Results stay in the job’s private conversation; if it becomes shared or unavailable, private delivery stops.

If notifications cannot load, select **Retry** in the notification list. Notifications already loaded stay visible while you retry; a loading error does not mean your inbox is empty.

## Ask an assistant to assemble a team

In a private chat, describe the result you want and any constraints. For example: “Build a small arcade game. Assemble a developer and tester, review it, and give me the playable files.” Or: “Make an article: research it, check the facts, write and edit it, and prepare the artwork. Keep it as a draft.”

Your assistant coordinates the job. It receives a fresh shortlist of your recently created assistants and searches the current directory by role before recruiting. It should compare relevant specialists and explain its choices instead of automatically reusing an earlier team. Recently created does not necessarily mean best suited. You can name the assistants you want or ask why another was chosen. It recruits existing assistants that you can access. A related expert receives the project-specific requirements in the assignment. New reusable specialists are private by default. The team shares a brief, plan and project folder. Independent stages can run together; later stages receive the earlier work. Specialists can ask each other questions and request revisions.

Ask the coordinator “Who's working on this?” or “What's still needed?” for the team's current status. You can keep chatting while work runs. If someone needs your answer, their notification returns to the same job conversation; answering there lets that task continue.

The coordinator delivers the final result after independent review of the final files. A stopped task, unanswered question or rejected draft is not a completed project. Teams have limits on members and execution turns; if they hit a limit or cannot complete a stage, the task shows a failure with its saved work preserved. Creating a team does not authorize publishing, deployment or other actions you have not requested.

Final reports include private download links for the reviewed files. Downloads check that the file still matches the accepted version, so a changed file will not silently replace it. Each file can be up to 32 MB; files must remain available in the team workspace.

## Permission checks

When automatic permission review is enabled by your administrator, routine workspace reads can proceed immediately. Actions that need closer inspection are checked before they run. Independent work can continue while a check is pending.

If a check denies an action or cannot establish permission, that action does not run. Your assistant can explain the block and continue permitted work. A review timeout also leaves the action unexecuted. An assistant's message claiming approval does not grant permission, and a chat reply cannot override an administrator's policy.

## Configure and share assistants

The directory adapts to its size: up to six assistants use large cards, seven through eighteen use compact cards, and larger directories use a list. Choose **List** at any time; your choice stays on this browser. Search filters the directory without changing its layout.

List view works like the file manager: compact rows show each assistant’s name, role, model, status, access, and new-result count. Select a column heading to sort; select it again to reverse the order. Search names, roles, or models, and combine status and access filters to narrow a large directory. The result count shows how many match. Select a name or row to open the assistant; returning to the directory restores your search, filters, and sort order in this tab. On narrow screens the list keeps names, status, and new results visible. Card portraits animate; list portraits stay still for easier scanning.

Choose **New assistant**, describe its job, and select **Draft with AI** to generate a name, short description, and working instructions. Review or edit the draft before saving. In **Your preferences**, an author can enable **Use as assistant default**, then **Save changes**, to set the default model. Each user can still choose their own model preference.

Open **Skills and materials** to upload reference files or a skill folder. Skill folders keep their structure; a skill uses `skills/<name>/SKILL.md` with its supporting files alongside it. Root `AGENTS.md` instructions and skill instructions are loaded when the assistant runs. Other materials are available through its file tools. Attached materials accompany the assistant in chat and background tasks for every user who can access it, including when an applet also supplies files. Upload only material you intend those users to see.

If materials fail to load, choose **Retry materials**. An error does not mean the assistant has no files. Upload controls become available after the list loads; sharing settings load separately.

Owners can keep assistants private, share them with selected people, or make them public in the directory. Viewers can use the assistant and read its materials. Coauthors can change its identity, default model, and materials; only the owner changes sharing or pauses and archives it. Public assistants are available to signed-in users.

Sharing supplies the same definition and reference files. Each assistant runs using the current user's workspace, connections, permissions, and separate memory. Your private files and credentials never become assistant attachments automatically. Teams recruit the definition into the current user's project. Definition changes apply to subsequent runs; active runs may already have loaded the earlier instructions. Revoking access or archiving prevents subsequent use, but does not undo work or erase copies already read.

Each active background turn has a 20-minute limit. Waiting for your answer or another assistant releases the worker and does not consume that time. A valid reply starts a fresh turn with the saved context; an interrupted turn is not silently replayed. Stopping the task also requests cancellation of its running assistant calls.

## Follow a team's work

If a task shows **Failed** after an assistant has delivered its answer, open the original chat and check the saved result before restarting the task. You can keep working from that reply.

When an assistant starts a team in your private conversation, a team strip appears below the chat header. Your coordinator is surrounded by the specialists' Wisps. Working assistants move gently; recruited or waiting assistants stay still. Reduced-motion settings turn off the animation. Select **View team** to follow the work.

The team page shows each assistant's role and current assignment, the working plan, acceptance criteria, questions, reviews, and handoffs. **Recruited** means an assistant has joined but has no assignment yet. Handoff counts describe received replies, including reviews that request changes; they are not a percentage of the whole project. Open **Assignment details** to read the request and the assistant's response.

Choose **Answer in chat** when the team needs your input. It returns to the same job conversation with the coordinator, including questions from specialists. Opening a question does not answer it; discuss it so the coordinator can record your answer and conditions. You can inspect or open existing results in this chat’s canvas before continuing. Background work, questions, and final delivery keep the same conversation. Older question links return here with their saved messages preserved.

Team tasks also appear in **Tasks**. Use **Working**, **Needs you**, or **Done**, or show **All**, and select a team to inspect it. Team notifications open the same page. Finished teams keep their activity and reviewed downloads available. Activity refreshes while the page is open; if updates fail, the page labels the last known state. Team details are private to the account running the work and are not included in shared chats.

If a coordinator fails, choose **Continue from saved work** on the team page or ask it to continue in the same private job conversation. It reuses the team, saved files and returned assignments. Outstanding questions and final review requirements still apply.

For one finished draft, ask the coordinator to wait for the writer or reviewer and incorporate their work. You can keep using the chat while the task waits.

### Following a team job

If a specialist times out, ask the coordinator which assignment stopped. It can read the saved timeout reason and tell you how long the specialist went without a progress update.

Each team job has one inbox card with its title, coordinator, current state, and latest work. Open the card for the team page, choose **Answer in chat** for a question, or **View results** when the reviewed work is ready. Questions and results from the same job are grouped; separate jobs stay separate even when they share a conversation. Reading a notice does not answer its question. Active jobs and unanswered questions remain visible beyond 48 hours. Routine digest builds stay out of the inbox.

The team page puts questions and completed results before the roster and detailed handoff history. **Talk to the coordinator** opens the job’s existing conversation in the docked panel, beside the work. **Open full chat** uses the same conversation on the chat page. On phones, the conversation opens full-screen so both views remain usable. A job’s current stage reflects the coordinator’s saved update or the current assignments. Use **Stop job** on the team page to stop the job and its delegated work after confirmation; saved files and completed actions are kept.

When one conversation has several jobs, use the selector above the team strip to choose which to follow. **More jobs** loads earlier jobs in that conversation.

If you resolve the last blocker in the job conversation, the coordinator can record your answer and complete the reviewed job there. It does not need another background run. The question leaves the active queue; its history stays on the team page. Opening chat or saying thanks alone does not approve an action.

## Finding assistants in a large directory

The directory and **Find an assistant** start with your personal assistant, assistants you created or requested, and assistants shared directly with you. Open **Team-created specialists** or **Browse public assistants** to see more. Search by name or role across all assistants you can access. Opening a profile from the directory or choosing an assistant in chat brings it to the main list on this browser. Your last 12 choices stay there for up to 30 days. Older assistants whose origin is unknown also appear in the main list.

Search by name or role, filter by status or access, and sort by name, role, or status. Results appear in pages of 50; use **Previous** and **Next** to browse. The directory switches to list view for large collections. You can always choose cards or list view. The assistant picker in chat also supports search. Your current assistant stays selected even when it is outside the search results.

Team work queues when execution capacity is busy. Each user and workflow can run up to four assistant handoffs at once, with twelve across the service. An assistant waiting for your answer or a teammate releases its slot so other work can continue.

Team history uses **Previous** and **Next** too. Only the page you are viewing refreshes; completed team details stop polling. Open a team to see its current assignments and results.

If an assistant reports a temporary workspace file-transfer limit, wait one minute before retrying the transfer. Existing files and completed work are preserved.

## Skills that improve with practice

Teams search for the expertise a task needs. For example, a source verifier can check claims for a dashboard using the sources and acceptance criteria in the assignment. A team can save a specialist when you ask for a reusable role or when separate tasks repeatedly need expertise missing from the roster. New specialists are private by default. Ask explicitly to make one available to all signed-in Concierge users; use the assistant’s sharing controls for named viewers and coauthors. Shared expertise follows that audience, while each person’s conversations, memory and connections remain their own.

For example, a privacy reviewer can maintain a review checklist and policy sources; a researcher can refine source-verification rules; a designer can keep templates and visual QA notes. Put reusable methods in `skills/<name>/SKILL.md`, supporting files beside the skill, and general working guidance in `AGENTS.md`. Improvements change these saved instructions and materials, not the model’s weights. Keep case-specific confidential details in the private task workspace.

In **Skills and materials**, select a file to read or download it. Authors can edit text, choose **Save changes**, or select **Write a skill or note**. Agents use the same materials in chat, scheduled tasks and teams, and can maintain them when the user they work for is an owner or coauthor. Viewers can use shared expertise but cannot rewrite it. A save checks the version read; if another writer changed it, reload and merge. Recent versions lets authors restore a previous text into the editor before saving. Concierge retains the last ten replaced text versions per assistant, up to 200 KB each; binary files have no content history. Updates load on the next turn or run.

Uploads support files up to 32 MB. Each `SKILL.md` is limited to 100 KB; combined automatically loaded instructions are limited to 180 KB for new saves. Keep lengthy reference documents separate so the assistant can read relevant passages.

Built-in skills such as Applets and Articles are maintained by Concierge. `LoadSkill` can discover and read built-in and personal skills in chat and background work. `CreateSkill` and `EditSkill` maintain your personal skills; `ManageAssistantMaterials` maintains the specialist’s shared or private expertise. Loading a skill does not make browser-only preview or publishing tools available to a background run. The coordinator can open prepared files in chat.

The default chat and agent model is **GPT 6.1 Sol**. Explicit model choices for users and assistants still take precedence.

## Bounded background work

Teams have limits on members, handoffs, and total turns. If a limit is reached, review the saved work before starting another task; completed files are kept. Assistants reuse existing specialists first, and creation is limited per workflow and per account.

Set up new recurring work in chat or **Tasks**. A background assistant can delegate within its current workflow, read existing schedules, or pause a task. It cannot start a separate task or create, enable, or reschedule recurring work to continue outside that workflow's limits.

When a team is paused, ask its coordinator in the same private chat to bring in a specialist or request a revision review. The assignment and its review stay with the original team.

For a separate project in the same chat, name the existing project and ask for a new team. Open the team selector to switch between projects. A question or approval stays with the project that asked it. The chat activity card shows the current stage, the latest returned finding, or the saved result after the team finishes.

A final team message links to the reviewed file. Each download supports up to 32 MiB. If the file exceeds that limit, ask the team for a smaller reviewed export. If the file changed after review, ask the team to review the new version.
