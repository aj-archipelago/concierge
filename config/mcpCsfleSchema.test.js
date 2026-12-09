/**
 * @jest-environment node
 */

import fs from "fs";
import path from "path";

describe("MCP credential CSFLE schema", () => {
    it("encrypts Google credentials, selected-file metadata, policies and activity receipts", () => {
        const source = fs.readFileSync(
            path.join(process.cwd(), "src/db.mjs"),
            "utf8",
        );
        const connections = source
            .split(".connectorconnections`]:")[1]
            .split(".connectoractivities`]:")[0];
        for (const field of ["credentials", "settings"]) {
            expect(connections).toMatch(
                new RegExp(
                    `${field}:[\\s\\S]*?encrypt:[\\s\\S]*?bsonType: "object"[\\s\\S]*?AEAD_AES_256_CBC_HMAC_SHA_512-Random`,
                ),
            );
        }
        const activities = source
            .split(".connectoractivities`]:")[1]
            .split(".users`]:")[0];
        expect(activities).toMatch(
            /details:[\s\S]*?encrypt:[\s\S]*?bsonType: "object"[\s\S]*?AEAD_AES_256_CBC_HMAC_SHA_512-Random/,
        );
    });
    it("keeps user MCP credential fields in the Mongo schema map", () => {
        const dbSource = fs.readFileSync(
            path.join(process.cwd(), "src/db.mjs"),
            "utf8",
        );

        expect(dbSource).toMatch(
            /\[`\$\{dbName\}\.users`\]:[\s\S]*mcpServers:[\s\S]*bsonType: "object"[\s\S]*algorithm: "AEAD_AES_256_CBC_HMAC_SHA_512-Random"/,
        );
        expect(dbSource).toMatch(
            /\[`\$\{dbName\}\.users`\]:[\s\S]*mcpOAuthPending:[\s\S]*bsonType: "object"[\s\S]*algorithm: "AEAD_AES_256_CBC_HMAC_SHA_512-Random"/,
        );
    });
});
