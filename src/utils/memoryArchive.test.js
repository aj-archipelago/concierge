/** @jest-environment node */
import { webcrypto } from "node:crypto";
import {
    openArchive,
    serializeMemory,
    encryptMemoryBackup,
    readMemoryBackup,
    verifyMemorySave,
} from "./memoryArchive";

const empty = {
    memoryUser: "",
    memorySelf: "",
    memoryTopics: "",
    memoryDirectives: "",
    memoryVersion: "3.1.0",
    memoryLegacy: "",
};
const line = "1|2026-01-01T00:00:00.000Z|قهوة ☕ | newsroom";
test.each([
    "",
    line,
    line + "\n" + line,
    "  " + line + "\r\n\n",
    line + "\nnonstandard\n",
    "古い記憶",
    " \t\n",
    line + "  ",
])("no-op edit and backup preserve every original character", (memoryUser) => {
    const input = { ...empty, memoryUser, memoryRevision: "live-revision" };
    const opened = openArchive(input);
    const saved = opened.structured
        ? serializeMemory(opened.items, opened.original)
        : JSON.parse(opened.raw);
    expect(saved).toEqual({ ...empty, memoryUser });
    expect(openArchive(saved).original).toEqual(saved);
});
test("old single block survives backup and import", () => {
    const original = {
        ...empty,
        memoryUser: line,
        memoryLegacy: "\r\noriginal | untouched\n",
    };
    const state = openArchive(original);
    expect(state.structured).toBe(false);
    expect(JSON.parse(state.raw)).toEqual(original);
});
test("structured edits preserve archive metadata, unrelated rows and duplicates", () => {
    const original = {
        ...empty,
        memorySelf: line,
        memoryUser: line + "\n" + line,
    };
    const state = openArchive(original);
    expect(state.structured).toBe(true);
    state.items.at(-1).content = "edited";
    expect(serializeMemory(state.items, state.original)).toEqual({
        ...original,
        memoryUser: line + "\n1|2026-01-01T00:00:00.000Z|edited",
    });
});
test.each([
    null,
    [],
    "invalid",
    { foo: "bar" },
    { ...empty, extension: "opaque" },
    { ...empty, memoryUser: 42 },
])("invalid import refuses replacement", (value) =>
    expect(() => openArchive(value)).toThrow(),
);

test("encrypted exports, historical imports and failed authentication", async () => {
    Object.defineProperty(global, "crypto", {
        value: webcrypto,
        configurable: true,
    });
    const key = "ef".repeat(32);
    const data = { ...empty, memoryLegacy: "private line 🦤".repeat(4000) };
    const raw = JSON.stringify(data);
    const backup = await encryptMemoryBackup(raw, key);
    expect(backup).not.toContain("private line");
    expect(await encryptMemoryBackup(raw, key)).not.toBe(backup);
    expect(await readMemoryBackup(backup, key)).toEqual(data);
    expect(await readMemoryBackup(raw, key)).toEqual(data);
    await expect(encryptMemoryBackup(raw, "")).rejects.toThrow();
    await expect(readMemoryBackup(backup, "de".repeat(32))).rejects.toThrow();
    const changed = JSON.parse(backup);
    changed.ciphertext =
        (changed.ciphertext.startsWith("A") ? "B" : "A") +
        changed.ciphertext.slice(1);
    await expect(
        readMemoryBackup(JSON.stringify(changed), key),
    ).rejects.toThrow();
});

test("editor acknowledges only a matching committed save and surfaces conflicts", () => {
    const text = JSON.stringify(empty);
    expect(() =>
        verifyMemorySave({ data: { sys_save_memory: { result: text } } }, text),
    ).not.toThrow();
    expect(() =>
        verifyMemorySave(
            {
                data: {
                    sys_save_memory: {
                        result: text,
                        errors: ["Memory changed. Reload before saving."],
                    },
                },
            },
            text,
        ),
    ).toThrow(/Reload/);
    expect(() =>
        verifyMemorySave({ data: { sys_save_memory: { result: "" } } }, text),
    ).toThrow();
});

test("a partial archive patches only the supplied section", () => {
    const partial = { memoryUser: line };
    const state = openArchive(partial);
    expect(state.structured).toBe(false);
    expect(JSON.parse(state.raw)).toEqual(partial);
});
