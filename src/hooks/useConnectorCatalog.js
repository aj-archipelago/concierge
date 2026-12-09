"use client";

import { useCallback, useEffect, useState } from "react";
import { googleDriveAppPath } from "../utils/googleDrivePaths";

export default function useConnectorCatalog({
    admin = false,
    autoFetch = true,
} = {}) {
    const [catalog, setCatalog] = useState(null);
    const [error, setError] = useState(null);
    const refresh = useCallback(async () => {
        try {
            const response = await fetch(
                googleDriveAppPath(
                    admin ? "/api/admin/connectors" : "/api/connectors",
                ),
                { cache: "no-store" },
            );
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setCatalog(data);
            setError(null);
        } catch (error) {
            setError(error.message || "connector_settings_unavailable");
        }
    }, [admin]);
    useEffect(() => {
        if (!autoFetch) return;
        refresh();
        window.addEventListener("focus", refresh);
        return () => window.removeEventListener("focus", refresh);
    }, [autoFetch, refresh]);
    return { catalog, setCatalog, error, refresh };
}
