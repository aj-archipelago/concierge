// Run inside the final worker image, using its production-only dependencies.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { gql } from "@apollo/client/index.js";
import { WebSocketServer } from "ws";
import { getClient } from "../jobs/graphql.mjs";

const timeout = setTimeout(() => {
    console.error("Worker runtime verification timed out");
    process.exit(1);
}, 15000);
let requests = 0;
let subscriptions = 0;
const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    assert.match(body.query, /query WorkerRuntimeProbe/);
    requests += 1;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ data: { workerRuntimeProbe: "http-ok" } }));
});
const sockets = new WebSocketServer({ server });
sockets.on("connection", (socket) => {
    socket.on("message", (raw) => {
        const message = JSON.parse(raw.toString());
        if (message.type === "connection_init") {
            socket.send(JSON.stringify({ type: "connection_ack" }));
        } else if (message.type === "subscribe") {
            assert.match(
                message.payload.query,
                /subscription WorkerRuntimeProbe/,
            );
            subscriptions += 1;
            socket.send(
                JSON.stringify({
                    id: message.id,
                    type: "next",
                    payload: { data: { workerRuntimeProbe: "ws-ok" } },
                }),
            );
            socket.send(JSON.stringify({ id: message.id, type: "complete" }));
        }
    });
});

let client;
try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    client = await getClient(
        `http://127.0.0.1:${server.address().port}/graphql`,
    );
    const result = await client.query({
        query: gql`
            query WorkerRuntimeProbe {
                workerRuntimeProbe
            }
        `,
        fetchPolicy: "no-cache",
    });
    assert.equal(result.data.workerRuntimeProbe, "http-ok");
    const values = [];
    await new Promise((resolve, reject) => {
        client
            .subscribe({
                query: gql`
                    subscription WorkerRuntimeProbe {
                        workerRuntimeProbe
                    }
                `,
            })
            .subscribe({
                next: (value) => values.push(value.data.workerRuntimeProbe),
                error: reject,
                complete: resolve,
            });
    });
    assert.deepEqual(values, ["ws-ok"]);
    assert.equal(requests, 1);
    assert.equal(subscriptions, 1);
    console.log(
        "Worker runtime verified: HTTP query and WebSocket subscription passed",
    );
} finally {
    client?.stop();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise((resolve) => sockets.close(resolve));
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    clearTimeout(timeout);
}
