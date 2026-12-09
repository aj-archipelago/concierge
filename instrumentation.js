export async function register() {
    // Edge instrumentation must never import native database/encryption modules.
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { registerNode } = await import("./instrumentation-node");
        await registerNode();
    }
}
