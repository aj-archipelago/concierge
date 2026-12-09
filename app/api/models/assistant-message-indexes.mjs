// Keep Cosmos's exact sort order, the model, and the deployment plan together.
// updatedAt rotates long-lived questions; _id gives equal timestamps a stable order.
export const ASSISTANT_MESSAGE_PENDING_INDEX = {
    key: { status: 1, updatedAt: 1, _id: 1 },
    name: "status_1_updatedAt_1__id_1",
};
