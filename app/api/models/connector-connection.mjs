import mongoose from "mongoose";

const schema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        userId: { type: String, required: true, index: true },
        provider: { type: String, required: true },
        // Encrypted as one object by the Mongo CSFLE schema. Never serialize it
        // into a user profile, assistant prompt, tool result, or activity entry.
        credentials: { type: mongoose.Schema.Types.Mixed, default: {} },
        settings: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { timestamps: true },
);

export default mongoose.models.ConnectorConnection ||
    mongoose.model("ConnectorConnection", schema);
