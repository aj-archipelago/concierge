import { createClient } from "graphql-ws";
import { getClient } from "../cortex-client";

jest.mock("graphql-ws", () => ({ createClient: jest.fn() }));

test("foreground subscriptions send GraphQL heartbeats during quiet chat turns", () => {
    getClient();
    expect(createClient).toHaveBeenCalledWith(
        expect.objectContaining({
            url: expect.stringMatching(/^wss?:\/\//),
            keepAlive: 30_000,
        }),
    );
});
