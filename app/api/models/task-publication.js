import mongoose from "mongoose";

// The unique endpoint id belongs to a publisher and pathway name. The legacy
// Workspace remains intact while a Task handles calls at this address.
const schema = new mongoose.Schema(
    {
        _id: String,
        owner: { type: mongoose.Schema.Types.ObjectId, required: true },
        automationId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            index: true,
        },
        publisher: { type: String, required: true },
        pathwayName: { type: String, required: true },
        ownerContextId: { type: String, required: true },
        assistantId: { type: String, required: true },
        assistantConnectorKeys: { type: [String], default: [] },
        connectorKeys: { type: [String], default: [] },
        // Used only by the fixed Cortex-to-Concierge callback.
        generation: { type: String, required: true },
        bridgeToken: { type: String, required: true, select: false },
    },
    { timestamps: true, collection: "taskpublications" },
);

export default mongoose.models.TaskPublication ||
    mongoose.model("TaskPublication", schema);
