import mongoose from "mongoose";

const schema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        userId: { type: String, required: true, index: true },
        provider: { type: String, required: true },
        entityId: { type: String, required: true },
        operation: { type: String, required: true },
        requestHash: { type: String, required: true },
        status: {
            type: String,
            enum: ["running", "succeeded", "failed", "uncertain"],
            required: true,
        },
        // Receipts only, never source document bodies or OAuth material.
        details: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { timestamps: true },
);
schema.index({ userId: 1, provider: 1, createdAt: -1 });
// Cosmos requires an index on the field used by the activity feed's sort.
schema.index({ createdAt: -1 });

export default mongoose.models.ConnectorActivity ||
    mongoose.model("ConnectorActivity", schema);
