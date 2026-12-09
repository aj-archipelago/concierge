---
id: "using-skills"
title: "Using Skills"
category: "skills"
date: "2026-04-17T09:00:00Z"
---

## Using Skills

Skills give the AI assistant specialized knowledge and instructions for specific tasks. You can create your own skills or manage existing ones to shape how Concierge responds.

### Opening the Skills Manager

- Click your **profile avatar** → **Settings** → **Capabilities** → **Skills**
- Or type `/skills` in the chat input as a shortcut

### What Skills Do

Each skill contains a set of instructions that are loaded into the chat when activated. Skills can include:

- Custom instructions or persona adjustments
- Domain-specific knowledge and guidelines
- Supporting files (documents, references, templates)

### Creating a Skill

1. Open **Settings** → **Capabilities** → **Skills** and click **New Skill**
2. Give the skill a **name** and optional **description**
3. Write the skill instructions in the content editor
4. Optionally attach supporting files (PDFs, documents, etc.)
5. Click **Save**

### Using a Skill in Chat

- Ask for the skill by its registered name, for example “Load `meeting-recap` and summarize this transcript.” The skill loader also accepts `skills/meeting-recap/SKILL.md`.
- For a saved workspace prompt, put the required output format directly in the prompt. Typing a skill path into that prompt passes the path to the model as text.

### Editing and Deleting Skills

- In the Skills Manager, click the **edit icon** next to a skill to update its name, description, or content
- Click the **delete icon** to remove a skill permanently

### Tips

- Skills are personal — they are only visible to you
- A skill can include reference files to give the AI access to specific documents
- Use skills for repeated tasks where you always want the same style or behavior (e.g. a writing tone, a coding style guide, a research template)

Applets using `agent.chat` can load skills by name. A shared applet uses the skills of the person running it. Skill access from an applet is read-only.
