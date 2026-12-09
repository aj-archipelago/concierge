/** @jest-environment node */
import { executeSkillTool } from "../agent-skills.js";
import { withAgentToolUser } from "../agent-tool-context.mjs";
import Skill from "../../models/skill.js";
import { GET, PUT } from "../../skills/[name]/route.js";
import { POST } from "../../skills/route.js";
jest.mock("../../models/skill.js", () => ({
    __esModule: true,
    default: { find: jest.fn(), findOne: jest.fn() },
}));
jest.mock("../../skills/[name]/route.js", () => ({
    GET: jest.fn(),
    PUT: jest.fn(),
}));
jest.mock("../../skills/route.js", () => ({ POST: jest.fn() }));
const user = { userId: "executing-user", contextId: "executing-context" };
const call = (tool, args, binding) =>
    withAgentToolUser(user, () =>
        executeSkillTool({ user, tool, args, binding }),
    );
beforeEach(() => {
    jest.clearAllMocks();
    Skill.find.mockReturnValue({
        select: () => ({
            lean: async () => [
                { name: "privacy", description: "Policy review" },
            ],
        }),
    });
    Skill.findOne.mockReturnValue({ lean: async () => null });
});
it.each([undefined, { taskId: "scheduled" }, { taskId: "team-member" }])(
    "loads built-ins and the executing user's personal catalog in context %j",
    async (binding) => {
        const listed = await (await call("loadskill", {}, binding)).json();
        expect(listed.data.skills.map((s) => s.name)).toEqual(
            expect.arrayContaining(["applets", "articles", "privacy"]),
        );
        expect(Skill.find).toHaveBeenCalledWith({ userId: user.userId });
        for (const name of ["applets", "articles"]) {
            const loaded = await (
                await call("loadskill", { name }, binding)
            ).json();
            expect(loaded.data.content.length).toBeGreaterThan(100);
            expect(loaded.data.editable).toBe(false);
            expect(loaded.data.instructions.includes("background")).toBe(
                Boolean(binding),
            );
        }
    },
);
it.each(["createskill", "editskill"])(
    "%s cannot replace a built-in",
    async (tool) => {
        expect(
            (await call(tool, { name: "Applets", content: "override" })).status,
        ).toBe(403);
        expect(PUT).not.toHaveBeenCalled();
        expect(POST).not.toHaveBeenCalled();
    },
);
it("loads personal content without replacing it with a silent empty skill on failure", async () => {
    GET.mockResolvedValueOnce(
        Response.json({ name: "privacy", content: "Check retention" }),
    ).mockResolvedValueOnce(
        Response.json({ error: "unavailable" }, { status: 503 }),
    );
    expect(
        (await (await call("loadskill", { name: "privacy" })).json()).data
            .content,
    ).toBe("Check retention");
    expect((await call("loadskill", { name: "privacy" })).status).toBe(503);
});
it.each([
    "skills/meeting-recap",
    "skills/meeting-recap/SKILL.md",
    "/workspace/files/skills/meeting-recap/SKILL.md",
])("loads the registered personal skill referenced by %s", async (name) => {
    GET.mockResolvedValueOnce(
        Response.json({ name: "meeting-recap", content: "Use short bullets." }),
    );
    const result = await (await call("loadskill", { name })).json();
    expect(GET).toHaveBeenCalledWith(expect.any(Request), {
        params: { name: "meeting-recap" },
    });
    expect(result.data.content).toBe("Use short bullets.");
    expect(result.data.skillDirectory).toBe(
        "/workspace/files/skills/meeting-recap",
    );
});
it("does not reinterpret an arbitrary workspace file as a personal skill", async () => {
    const response = await call("loadskill", {
        name: "/workspace/files/chats/example/meeting-recap-SKILL.md",
    });
    expect(response.status).toBe(400);
    expect(GET).not.toHaveBeenCalled();
});
it("requires readable instructions before reporting a successful load", async () => {
    GET.mockResolvedValueOnce(
        Response.json({ name: "meeting-recap", content: " " }),
    );
    expect((await call("loadskill", { name: "meeting-recap" })).status).toBe(
        503,
    );
});
it("creates and edits through ordinary authenticated APIs and refuses duplicate creation", async () => {
    POST.mockImplementation(async (req) =>
        Response.json(await req.json(), { status: 201 }),
    );
    PUT.mockImplementation(async (req) => Response.json(await req.json()));
    expect(
        (
            await call("createskill", {
                name: "privacy",
                description: "Review",
                content: "Check consent",
                userId: "forged",
            })
        ).status,
    ).toBe(201);
    expect(
        await (
            await call("editskill", {
                name: "privacy",
                content: "Check consent and retention",
            })
        ).json(),
    ).toEqual({ content: "Check consent and retention" });
    Skill.findOne.mockReturnValue({ lean: async () => ({ name: "privacy" }) });
    expect(
        (await call("createskill", { name: "privacy", content: "reset" }))
            .status,
    ).toBe(409);
});
