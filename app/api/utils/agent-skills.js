import {
    BUILT_IN_SKILLS,
    getBuiltInSkill,
    resolveSkillName,
} from "../../../src/utils/skills.js";
import Skill from "../models/skill.js";
import { GET as readSkill, PUT as editSkill } from "../skills/[name]/route.js";
import { POST as createSkill } from "../skills/route.js";
const requestFor = (body) =>
    new Request("http://agent-tools.internal/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

export async function executeSkillTool({ user, tool, args, binding }) {
    const reference =
        typeof args.name === "string" ? args.name.toLowerCase().trim() : "";
    const name = tool === "loadskill" ? resolveSkillName(args.name) : reference;
    const builtIn = getBuiltInSkill(name);
    if (tool === "loadskill") {
        if (
            args.name == null ||
            (typeof args.name === "string" && !reference)
        ) {
            const personal = await Skill.find({ userId: user.userId })
                .select("name description")
                .lean();
            return Response.json({
                success: true,
                data: {
                    skills: [
                        ...BUILT_IN_SKILLS.map(({ name, description }) => ({
                            name,
                            description,
                            builtIn: true,
                        })),
                        ...personal
                            .filter((skill) => !getBuiltInSkill(skill.name))
                            .map(({ name, description }) => ({
                                name,
                                description,
                                builtIn: false,
                            })),
                    ],
                },
            });
        }
        if (!name)
            return Response.json(
                {
                    error: "Use the registered skill name or its skills/<name>/SKILL.md path. Read other workspace files using file tools.",
                },
                { status: 400 },
            );
        const context = binding?.taskId
            ? "You are working in the background. Browser and canvas UI tools may be unavailable; use available workspace tools to prepare files, and let the coordinator open them in chat. Never claim a preview or publication happened without a tool receipt."
            : "Use the tools available in this turn.";
        if (builtIn)
            return Response.json({
                success: true,
                data: {
                    ...builtIn,
                    builtIn: true,
                    editable: false,
                    instructions: context,
                },
            });
        const response = await readSkill(requestFor({}), { params: { name } });
        if (!response.ok) return response;
        const data = await response.json();
        if (typeof data.content !== "string" || !data.content.trim())
            return Response.json(
                {
                    error: "Skill instructions are unavailable. Retry the load before applying the skill.",
                },
                { status: 503 },
            );
        return Response.json({
            success: true,
            data: {
                ...data,
                builtIn: false,
                editable: !binding?.skillsOnly,
                skillDirectory: `/workspace/files/skills/${name}`,
                instructions: binding?.skillsOnly
                    ? context
                    : `${context} Personal skills belong to the executing user, not the shared assistant author. Use EditSkill to update them. For assistant-owned expertise use ManageAssistantMaterials.`,
            },
        });
    }
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name))
        return Response.json({ error: "Invalid skill name" }, { status: 400 });
    if (builtIn)
        return Response.json(
            {
                error: "Built-in skills are maintained by Concierge. Create a differently named personal skill or attach a specialist skill instead.",
            },
            { status: 403 },
        );
    if (tool === "createskill") {
        const existing = await Skill.findOne({
            userId: user.userId,
            name,
        }).lean();
        if (existing)
            return Response.json(
                { error: "Skill already exists. Load it and use EditSkill." },
                { status: 409 },
            );
        return createSkill(
            requestFor({
                name,
                description: args.description,
                content: args.content,
            }),
        );
    }
    return editSkill(
        requestFor({ description: args.description, content: args.content }),
        { params: { name } },
    );
}
