import mongoose from "mongoose";

const schema = new mongoose.Schema({
    // User/app pair. Mongo's existing _id index serializes concurrent opens.
    _id: { type: String, required: true },
    chatId: { type: mongoose.Schema.Types.ObjectId, required: true },
    initialized: { type: Boolean, default: false },
});

export default mongoose.models.AppletDiscussion ||
    mongoose.model("AppletDiscussion", schema);
