export const ASSISTANTS_TOUR_ID = "assistants-4.2";

export function getAssistantsTourSteps(t) {
    return ["personal", "specialists", "tasks", "control"].map((step) => ({
        id: step,
        target: null,
        placement: "center",
        title: t(`assistantsTour.${step}.title`),
        body: t(`assistantsTour.${step}.body`),
    }));
}
