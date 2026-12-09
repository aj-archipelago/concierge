/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Chat from "../models/chat.mjs";
import AppletDiscussion from "../models/applet-discussion";
import { getAppletDiscussionChatId } from "./discussions";

jest.mock("../chats/message-store", () => ({
    EXTERNAL_MESSAGE_STORAGE: "external",
}));

let server;
const user = { _id: new mongoose.Types.ObjectId() };
const applet = { _id: new mongoose.Types.ObjectId(), name: "News desk" };
beforeAll(async () => {
    server = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(server.getUri());
});
afterAll(async () => {
    await mongoose.disconnect();
    await server?.stop();
});
beforeEach(async () => {
    await Promise.all([Chat.deleteMany({}), AppletDiscussion.deleteMany({})]);
});

test("simultaneous opens reuse one private chat without resetting history or title", async () => {
    const ids = await Promise.all(
        Array.from({ length: 12 }, () =>
            getAppletDiscussionChatId(user, applet),
        ),
    );
    expect(new Set(ids).size).toBe(1);
    expect(await Chat.countDocuments()).toBe(1);
    const chat = await Chat.findById(ids[0]);
    expect(chat.isPublic).toBe(false);
    expect(String(chat.discussionAppletId)).toBe(String(applet._id));
    expect(chat.messageStorageMode).toBe("external");
    await Chat.updateOne(
        { _id: chat._id },
        { title: "My changes", nextMessageSequence: 4 },
    );
    await getAppletDiscussionChatId(user, applet);
    const reopened = await Chat.findById(ids[0]);
    expect(reopened.title).toBe("My changes");
    expect(reopened.nextMessageSequence).toBe(4);
    expect(reopened.messageStorageGeneration).toEqual(
        chat.messageStorageGeneration,
    );
});

test("editors and different apps have separate conversations", async () => {
    const ids = await Promise.all([
        getAppletDiscussionChatId(user, applet),
        getAppletDiscussionChatId(
            { _id: new mongoose.Types.ObjectId() },
            applet,
        ),
        getAppletDiscussionChatId(user, {
            ...applet,
            _id: new mongoose.Types.ObjectId(),
        }),
    ]);
    expect(new Set(ids).size).toBe(3);
});

test("simultaneous opens after deletion create one fresh chat with a new ID", async () => {
    const oldId = await getAppletDiscussionChatId(user, applet);
    await Chat.deleteOne({ _id: oldId });
    const ids = await Promise.all(
        Array.from({ length: 8 }, () =>
            getAppletDiscussionChatId(user, applet),
        ),
    );
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).not.toBe(oldId);
    expect(await Chat.countDocuments()).toBe(1);
    expect((await Chat.findById(ids[0])).messages).toHaveLength(0);
});

test("an interrupted reservation can be completed on the next open", async () => {
    const chatId = new mongoose.Types.ObjectId();
    await AppletDiscussion.create({
        _id: `${user._id}:${applet._id}`,
        chatId,
        initialized: false,
    });
    expect(await getAppletDiscussionChatId(user, applet)).toBe(String(chatId));
    expect(await Chat.countDocuments()).toBe(1);
});
