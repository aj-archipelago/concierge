/** @jest-environment node */
import { withEntityDefaults } from "../colleagues.js";
import User from "../../models/user.mjs";
import { DEFAULT_CHAT_MODEL } from "../../../../src/utils/constants.js";
it("uses cortex-agent-chat (Automatic) for new accounts and unconfigured assistants while preserving explicit choices", () => {
    expect(DEFAULT_CHAT_MODEL).toBe("cortex-agent-chat");
    expect(new User().agentModel).toBe(DEFAULT_CHAT_MODEL);
    for (const kind of ["personal", "colleague", "shared"]) {
        expect(withEntityDefaults({ kind }, {}).model).toBe(DEFAULT_CHAT_MODEL);
        expect(
            withEntityDefaults(
                { kind, model: "chosen-model" },
                { agentModel: "personal-choice" },
            ).model,
        ).toBe("chosen-model");
    }
    expect(
        withEntityDefaults(
            { kind: "personal" },
            { agentModel: "personal-choice" },
        ).model,
    ).toBe("personal-choice");
});
