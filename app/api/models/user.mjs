import { DEFAULT_CHAT_MODEL } from "../../../src/utils/constants.js";
import mongoose from "mongoose";
import { isReasoningEffortName } from "../../../src/utils/modelReasoningEffort.js";
import uploadedDocsSchema from "./uploaded-docs.mjs";
// Define the User schema
const userSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        username: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            minlength: 3,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        aiMemorySelfModify: {
            type: Boolean,
            required: true,
            default: true,
        },
        contextId: {
            type: String,
            required: true,
            trim: true,
        },
        contextKey: {
            type: String,
            required: false,
            trim: true,
        },
        previousContextKey: {
            type: String,
            required: false,
            trim: true,
        },
        aiName: {
            type: String,
            required: false,
            default: "Concierge",
        },
        agentModel: {
            type: String,
            required: false,
            default: DEFAULT_CHAT_MODEL,
        },
        useCustomEntities: {
            type: Boolean,
            required: false,
            default: false,
        },
        reasoningEffort: {
            type: String,
            required: false,
            default: "low",
            validate: {
                validator: (value) =>
                    value == null || isReasoningEffortName(value),
                message: "Invalid reasoning effort",
            },
        },
        uploadedDocs: {
            type: [uploadedDocsSchema],
            required: false,
            default: [],
        },
        recentChatIds: {
            type: [mongoose.Schema.Types.ObjectId],
            ref: "Chat",
            required: false,
        },
        activeChatId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Chat",
            required: false,
        },
        homeAppletId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Applet",
            required: false,
        },
        homeAppletDirectory: {
            type: [
                {
                    appletId: {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: "Applet",
                        required: true,
                    },
                    order: {
                        type: Number,
                        required: true,
                        min: 0,
                    },
                    addedAt: {
                        type: Date,
                        default: Date.now,
                    },
                },
            ],
            required: false,
            default: [],
        },
        homeItems: {
            type: [
                {
                    type: {
                        type: String,
                        enum: ["digest", "automation", "applet", "group"],
                        required: true,
                    },
                    groupId: {
                        type: String,
                        required: false,
                    },
                    title: {
                        type: String,
                        required: false,
                    },
                    blockId: {
                        type: String,
                        required: false,
                    },
                    automationId: {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: "Automation",
                        required: false,
                    },
                    appletId: {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: "Applet",
                        required: false,
                    },
                    size: {
                        type: String,
                        enum: ["mini", "large"],
                        default: "large",
                    },
                    order: {
                        type: Number,
                        required: true,
                        min: 0,
                    },
                    addedAt: {
                        type: Date,
                        default: Date.now,
                    },
                },
            ],
            required: false,
            default: [],
        },
        homeItemsConfigured: {
            type: Boolean,
            required: false,
            default: false,
        },
        homeItemsDefaultGroupMigrated: {
            type: Boolean,
            required: false,
            default: false,
        },
        homeLegacyDigestsMigrated: {
            type: Boolean,
            required: false,
        },
        lastActiveAt: {
            type: Date,
            required: false,
        },
        role: {
            type: String,
            required: true,
            enum: ["user", "admin"],
            default: "user",
        },
        apps: {
            type: [
                {
                    appId: {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: "App",
                        required: true,
                    },
                    order: {
                        type: Number,
                        required: true,
                        min: 0,
                    },
                    addedAt: {
                        type: Date,
                        default: Date.now,
                    },
                },
            ],
            required: false,
            default: [],
        },
        sidebarAppsVersion: {
            type: Number,
            required: false,
            default: 0,
        },
        profilePicture: {
            type: String,
            required: false,
            trim: true,
        },
        profilePictureHash: {
            type: String,
            required: false,
            trim: true,
        },
        profilePictureBlobPath: {
            type: String,
            required: false,
            trim: true,
        },
        personalEntityId: {
            type: String,
            required: false,
            trim: true,
        },
        personalEntityProvisioningAt: {
            type: Date,
            required: false,
        },
        tasksWelcomeDismissedAt: { type: Date, required: false },
        mcpServers: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
            default: {},
        },
        mcpOAuthPending: {
            type: mongoose.Schema.Types.Mixed,
            required: false,
        },
    },
    {
        timestamps: true,
        toJSON: {
            virtuals: true,
        },
    },
);

userSchema.virtual("initials").get(function () {
    return this.name
        ?.split(" ")
        .map((n) => n[0]?.toUpperCase() || "")
        .join("");
});

// index for createdAt descending
userSchema.index({ createdAt: -1 });
userSchema.index({ "apps.appId": 1 });
userSchema.index({ homeAppletId: 1 });
userSchema.index({ "homeAppletDirectory.appletId": 1 });
userSchema.index({ "homeItems.type": 1 });
userSchema.index({ "homeItems.appletId": 1 });
userSchema.index({ "homeItems.automationId": 1 });

// Create the User model from the schema
const User = mongoose.models?.User || mongoose.model("User", userSchema);

export default User;
