"use client";

import { useContext } from "react";
import PageHeader from "../../src/layout/PageHeader";
import { McpConfigContent } from "../../src/components/chat/McpConfigDialog";
import { LanguageContext } from "../../src/contexts/LanguageProvider";

export default function ConnectorsPage() {
    const { direction } = useContext(LanguageContext);
    return (
        <main dir={direction} className="mx-auto w-full max-w-3xl p-4 sm:p-6">
            <PageHeader titleKey="Connectors" />
            <McpConfigContent />
        </main>
    );
}
