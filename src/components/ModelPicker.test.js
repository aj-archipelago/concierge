import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import ModelPicker, { ModelSpeed } from "./ModelPicker";
jest.mock("../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "rtl" }),
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../app/queries/modelPerformance", () => ({
    useModelPerformance: () => ({ data: {} }),
}));
const models = [
    {
        modelId: "sol",
        displayName: "Sol",
        provider: "openai",
        pickerFeatured: true,
    },
    {
        modelId: "argon",
        displayName: "Argon",
        provider: "google",
        pickerFeatured: true,
    },
    {
        modelId: "old",
        displayName: "Older",
        provider: "openai",
        pickerFeatured: false,
    },
];
test("shows featured vendors, searches the full catalog and selects without waiting", () => {
    const save = jest.fn();
    render(<ModelPicker models={models} value="sol" onChange={save} />);
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option")).toHaveLength(2);
    fireEvent.click(
        screen.getByRole("button", { name: "modelPicker.allModels" }),
    );
    expect(screen.getAllByRole("option")).toHaveLength(3);
    fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "Older" },
    });
    fireEvent.click(screen.getByRole("option", { name: /Older/ }));
    expect(save).toHaveBeenCalledWith("old");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
test("keeps a selected older model visible and supports keyboard choice", () => {
    const save = jest.fn();
    render(<ModelPicker models={models} value="old" onChange={save} />);
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("option", { name: /Older/ })).toHaveAttribute(
        "aria-selected",
        "true",
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: /Older/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "End" });
    expect(screen.getByRole("option", { name: /Argon/ })).toHaveFocus();
});
test.each([
    ["quick", 10000, "fast"],
    ["moderate", 10000, "moderate"],
    ["slow", 10000, "slow"],
    ["quick", -1, "unknown"],
    ["unavailable", undefined, "unavailable"],
    ["unknown", undefined, "unknown"],
])("renders the %s reading with expiry offset %s", (status, offset, key) => {
    render(<ModelSpeed reading={{ status, expiresAt: Date.now() + offset }} />);
    expect(screen.getByText(`modelPicker.speed.${key}`)).toBeInTheDocument();
});

test("expires a measured badge even if the next fetch fails", () => {
    jest.useFakeTimers();
    try {
        render(
            <ModelSpeed
                reading={{ status: "moderate", expiresAt: Date.now() + 100 }}
            />,
        );
        act(() => jest.advanceTimersByTime(101));
        expect(
            screen.getByText("modelPicker.speed.unknown"),
        ).toBeInTheDocument();
    } finally {
        jest.useRealTimers();
    }
});

test("badges cover all models even before a performance response", () => {
    render(
        <ModelPicker
            models={[
                ...models,
                {
                    modelId: "offline",
                    displayName: "Offline",
                    isAvailable: false,
                },
            ]}
            value="sol"
            onChange={jest.fn()}
        />,
    );
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(
        screen.getByRole("button", { name: "modelPicker.allModels" }),
    );
    expect(screen.getAllByText("modelPicker.speed.unknown")).toHaveLength(3);
    expect(
        screen.getByRole("option", { name: /Offline.*speed.unavailable/ }),
    ).toBeDisabled();
});

test("offers a visible control for hidden choices and a return to the top", () => {
    render(<ModelPicker models={models} value="sol" onChange={jest.fn()} />);
    fireEvent.click(screen.getByRole("combobox"));
    const list = screen.getByRole("listbox");
    Object.defineProperties(list, {
        clientHeight: { value: 100 },
        scrollHeight: { value: 400 },
    });
    list.scrollTo = jest.fn();
    fireEvent.scroll(list);
    fireEvent.click(
        screen.getByRole("button", { name: "modelPicker.scrollMore" }),
    );
    expect(list.scrollTo).toHaveBeenCalledWith({ top: 80, behavior: "smooth" });
    list.scrollTop = 300;
    fireEvent.scroll(list);
    fireEvent.click(
        screen.getByRole("button", { name: "modelPicker.backToTop" }),
    );
    expect(list.scrollTo).toHaveBeenLastCalledWith({
        top: 0,
        behavior: "smooth",
    });
});

test("measures the portalled list as soon as it mounts", () => {
    const originalObserver = global.ResizeObserver;
    const observers = [];
    global.ResizeObserver = class {
        constructor(callback) {
            this.callback = callback;
            this.elements = new Set();
            observers.push(this);
        }
        observe(element) {
            this.elements.add(element);
        }
        unobserve(element) {
            this.elements.delete(element);
        }
        disconnect() {}
    };
    const { unmount } = render(
        <ModelPicker models={models} value="sol" onChange={jest.fn()} />,
    );
    try {
        fireEvent.click(screen.getByRole("combobox"));
        const list = screen.getByRole("listbox");
        const observer = observers.find((item) => item.elements.has(list));
        expect(observer).toBeDefined();
        Object.defineProperties(list, {
            clientHeight: { value: 100 },
            scrollHeight: { value: 400 },
        });
        act(() => observer.callback());
        expect(
            screen.getByRole("button", { name: "modelPicker.scrollMore" }),
        ).toBeVisible();
    } finally {
        unmount();
        global.ResizeObserver = originalObserver;
    }
});

test("keyboard arrows follow desktop columns and RTL reading order", () => {
    const moreModels = [
        ...models,
        {
            modelId: "nova",
            displayName: "Nova",
            provider: "google",
            pickerFeatured: true,
        },
    ];
    render(
        <ModelPicker models={moreModels} value="sol" onChange={jest.fn()} />,
    );
    fireEvent.click(screen.getByRole("combobox"));
    const list = screen.getByRole("listbox");
    const computedStyle = jest
        .spyOn(window, "getComputedStyle")
        .mockReturnValue({
            gridTemplateColumns: "100px 100px",
        });
    const choices = screen.getAllByRole("option");
    choices[0].focus();
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(choices[2]).toHaveFocus();
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(choices[1]).toHaveFocus();
    computedStyle.mockRestore();
});
