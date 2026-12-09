import { Suspense } from "react";
import ConnectorOAuthCallback from "../../../src/components/chat/ConnectorOAuthCallback";
export default function CallbackPage() {
    return (
        <Suspense>
            <ConnectorOAuthCallback provider="github" />
        </Suspense>
    );
}
