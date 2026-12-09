import {
    createCipheriv,
    createDecipheriv,
    createHash,
    randomBytes,
} from "node:crypto";
import Connection from "../models/connector-connection.mjs";
import {
    connectionId,
    connectorError,
    saveConnection,
    withConnectorConnection,
} from "./connector-store.mjs";

// Reserved internal identity; never accepted from a request. Reuses the existing
// encrypted connector collection so an admin can configure a fresh deployment.
const owner = { _id: "__connector_administration__", contextId: "system" };
const provider = "configuration";
function encryptionKey() {
    const source = Buffer.from(
        process.env.MONGO_ENCRYPTION_KEY || "",
        "base64",
    );
    if (source.length !== 96)
        throw connectorError("connector_encryption_required", 503);
    return createHash("sha256")
        .update("concierge:connector-admin:v1\0")
        .update(source)
        .digest();
}
export function sealConnectorConfiguration(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
    const data = Buffer.concat([
        cipher.update(JSON.stringify(value), "utf8"),
        cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), data]
        .map((part) => part.toString("base64"))
        .join(".");
}
function decode(document) {
    if (!document?.credentials?.sealed) return { revision: 0, providers: {} };
    const [iv, tag, data] = document.credentials.sealed
        .split(".")
        .map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return JSON.parse(
        Buffer.concat([decipher.update(data), decipher.final()]).toString(
            "utf8",
        ),
    );
}
export async function readConnectorAdministration() {
    return decode(await Connection.findById(connectionId(owner._id, provider)));
}
export async function writeConnectorAdministration(revision, admin, change) {
    return withConnectorConnection(owner, provider, async (document) => {
        const current = decode(document);
        if (revision !== current.revision)
            throw connectorError("connector_settings_conflict", 409);
        const next = await change(current);
        next.revision = current.revision + 1;
        next.updatedAt = new Date().toISOString();
        next.updatedBy = String(admin._id);
        document.credentials = { sealed: sealConnectorConfiguration(next) };
        await saveConnection(document);
        return next;
    });
}
