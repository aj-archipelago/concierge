import { Types } from "mongoose";
import Chat from "../models/chat.mjs";
import AppletDiscussion from "../models/applet-discussion";
import { EXTERNAL_MESSAGE_STORAGE } from "../chats/message-store";

// Keep app discussions private to each user, with ordinary random chat IDs.
// A deleted conversation gets a new ID, so old links and delayed message
// cleanup can never reach its replacement. No compound index is required.
export async function getAppletDiscussionChatId(user, applet) {
    const key = `${user._id}:${applet._id}`;
    let binding;
    try {
        binding = await AppletDiscussion.findOneAndUpdate(
            { _id: key },
            {
                $setOnInsert: {
                    chatId: new Types.ObjectId(),
                    initialized: false,
                },
            },
            { upsert: true, new: true },
        );
    } catch (error) {
        if (error.code !== 11000) throw error;
        binding = await AppletDiscussion.findById(key);
    }
    for (let attempt = 0; binding && attempt < 5; attempt++) {
        const filter = {
            _id: binding.chatId,
            userId: user._id,
            discussionAppletId: applet._id,
        };
        if (!binding.initialized) {
            try {
                await Chat.findOneAndUpdate(
                    filter,
                    {
                        $setOnInsert: {
                            title: applet.name || "Applet",
                            titleSetByUser: true,
                            messages: [],
                            messageStorageMode: EXTERNAL_MESSAGE_STORAGE,
                            messageStorageGeneration: new Types.ObjectId(),
                            nextMessageSequence: 0,
                        },
                    },
                    { upsert: true, new: true, setDefaultsOnInsert: true },
                );
            } catch (error) {
                if (error.code !== 11000 || !(await Chat.exists(filter)))
                    throw error;
            }
            await AppletDiscussion.updateOne(
                { _id: key, chatId: binding.chatId },
                { $set: { initialized: true } },
            );
            return String(binding.chatId);
        }
        if (await Chat.exists(filter)) return String(binding.chatId);
        // Compare-and-set so simultaneous opens after deletion choose one
        // replacement. The loser reloads the winner's reservation.
        binding =
            (await AppletDiscussion.findOneAndUpdate(
                { _id: key, chatId: binding.chatId },
                {
                    $set: { chatId: new Types.ObjectId(), initialized: false },
                },
                { new: true },
            )) || (await AppletDiscussion.findById(key));
    }
    throw new Error("Could not reserve an app discussion");
}
