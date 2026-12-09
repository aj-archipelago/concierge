import mongoose from "mongoose";

const schema = new mongoose.Schema(
    {
        _id: String,
        owner: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            index: true,
        },
        connectorKeys: { type: [String], required: true },
        bridgeToken: { type: String, required: true, select: false },
    },
    { collection: "assistanttaskconnections", timestamps: true },
);
const AssistantTaskConnections =
    mongoose.models.AssistantTaskConnections ||
    mongoose.model("AssistantTaskConnections", schema);

export async function findAssistantTaskConnections(
    id,
    { withToken = false } = {},
) {
    try {
        const query = AssistantTaskConnections.findById(id);
        if (withToken) query.select("+bridgeToken");
        return await query.lean();
    } catch (error) {
        // Cosmos may report NamespaceNotFound before the first account is attached.
        if (error.code === 26) return null;
        throw error;
    }
}

export default AssistantTaskConnections;
