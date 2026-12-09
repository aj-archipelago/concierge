import mongoose from "mongoose";

// One durable writer per assistant. No expiring lease: a crashed or uncertain
// storage write must be reconciled before another writer can overtake it.
const schema = new mongoose.Schema(
    {
        _id: String,
        pending: { type: mongoose.Schema.Types.Mixed, default: null },
        history: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
    { timestamps: true },
);
export default mongoose.models.AssistantMaterialState ||
    mongoose.model("AssistantMaterialState", schema);
