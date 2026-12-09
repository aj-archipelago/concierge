// Parse all memory sections into a flat list with section field
export const parseAllMemory = (parsedMemory) => {
    const allItems = [];
    const sections = [
        { key: "memorySelf", label: "Self" },
        { key: "memoryUser", label: "User" },
        { key: "memoryDirectives", label: "Directives" },
        { key: "memoryTopics", label: "Topics" },
    ];

    sections.forEach((section) => {
        const memoryString = parsedMemory[section.key] || "";
        if (!memoryString || !memoryString.trim()) return;

        const lines = memoryString.split("\n");
        lines.forEach((line, index) => {
            const trimmed = line.trim();
            if (!trimmed) return;

            const parts = trimmed.split("|");
            if (parts.length >= 3) {
                allItems.push({
                    id: `${section.key}-${index}`,
                    section: section.key,
                    sectionLabel: section.label,
                    priority: parts[0].trim(),
                    timestamp: parts[1].trim(),
                    content: parts.slice(2).join("|").trim(),
                });
            }
        });
    });

    return allItems;
};

// Serialize items back to memory structure
export const serializeMemory = (items, original = {}) => {
    const sections = {
        memorySelf: [],
        memoryUser: [],
        memoryDirectives: [],
        memoryTopics: [],
    };

    items.forEach((item) => {
        const timestamp = item.timestamp || new Date().toISOString();
        sections[item.section].push(
            `${item.priority}|${timestamp}|${item.content}`,
        );
    });

    return {
        ...original,
        memorySelf: sections.memorySelf.join("\n"),
        memoryUser: sections.memoryUser.join("\n"),
        memoryDirectives: sections.memoryDirectives.join("\n"),
        memoryTopics: sections.memoryTopics.join("\n"),
        memoryVersion: original.memoryVersion ?? "",
    };
};

export function openArchive(value) {
    if (!value || Array.isArray(value) || typeof value !== "object")
        throw new Error("Invalid memory archive");
    const { memoryRevision, ...original } = value;
    if (
        ![
            "memorySelf",
            "memoryDirectives",
            "memoryTopics",
            "memoryUser",
            "memoryLegacy",
        ].some((name) => Object.hasOwn(original, name))
    )
        throw new Error("Invalid memory archive");
    const supported = [
        "memorySelf",
        "memoryUser",
        "memoryDirectives",
        "memoryTopics",
        "memoryVersion",
        "memoryLegacy",
    ];
    if (
        Object.entries(original).some(
            ([name, value]) =>
                !supported.includes(name) || typeof value !== "string",
        )
    )
        throw new Error(
            "Unsupported memory archive. The original file has been preserved.",
        );
    const items = parseAllMemory(original);
    const reconstructed = serializeMemory(items, original);
    const structured =
        !original.memoryLegacy &&
        [
            "memorySelf",
            "memoryDirectives",
            "memoryUser",
            "memoryTopics",
            "memoryVersion",
        ].every((name) => Object.hasOwn(original, name)) &&
        Object.entries(original).every(
            ([name, content]) =>
                typeof content === "string" && reconstructed[name] === content,
        );
    return {
        original,
        items,
        structured,
        raw: JSON.stringify(original, null, 2),
    };
}

const backupFormat = "concierge-memory-aes-gcm-v1";

async function backupKey(secret) {
    if (typeof secret !== "string")
        throw new Error("Memory backup key unavailable.");
    const bytes = /^[a-f0-9]{64}$/i.test(secret)
        ? Uint8Array.from(secret.match(/../g), (pair) => parseInt(pair, 16))
        : new TextEncoder().encode(secret);
    if (bytes.length !== 32) throw new Error("Memory backup key unavailable.");
    return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
        "encrypt",
        "decrypt",
    ]);
}

function encodeBytes(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
}

const decodeBytes = (value) =>
    Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

export async function encryptMemoryBackup(text, secret) {
    const key = await backupKey(secret);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(text),
    );
    return JSON.stringify({
        format: backupFormat,
        iv: encodeBytes(iv),
        ciphertext: encodeBytes(new Uint8Array(ciphertext)),
    });
}

export async function readMemoryBackup(text, secret) {
    const file = JSON.parse(text);
    if (file?.format !== backupFormat) return openArchive(file).original;
    const key = await backupKey(secret);
    const iv = decodeBytes(file.iv);
    if (iv.byteLength !== 12) throw new Error("Invalid memory backup.");
    const bytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        key,
        decodeBytes(file.ciphertext),
    );
    return openArchive(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    ).original;
}

export function verifyMemorySave(response, text) {
    const saved = response?.data?.sys_save_memory;
    if (!saved || saved.errors?.length || saved.result !== text)
        throw new Error(saved?.errors?.join(", ") || "Memory save failed.");
}
