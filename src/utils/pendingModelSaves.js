const pending = new Map();

// Serialize writes per assistant, including saves from different settings surfaces.
export function queueAssistantSave(id, save) {
    if (!id) return save();
    const previous = pending.get(id);
    const next = (previous ? previous.catch(() => {}) : Promise.resolve()).then(
        save,
    );
    pending.set(id, next);
    const clear = () => {
        if (pending.get(id) === next) pending.delete(id);
    };
    next.then(clear, clear);
    return next;
}

export async function waitForAssistantSave(id) {
    while (pending.has(id)) await pending.get(id);
}
