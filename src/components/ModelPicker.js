"use client";

import {
    useCallback,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import { Check, ChevronDown, ChevronUp, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { LanguageContext } from "../contexts/LanguageProvider";
import { useModelPerformance } from "../../app/queries/modelPerformance";
import { pickerModels } from "../utils/modelCatalog";
import styles from "./ModelPicker.module.css";

const speedColors = {
    quick: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    moderate: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
    slow: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
};
const neutralSpeedColor =
    "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300";

export function ModelSpeed({ reading, unavailable = false }) {
    const { t } = useTranslation();
    const [, refresh] = useState(0);
    const expiresAt = reading?.expiresAt;
    useEffect(() => {
        const remaining = expiresAt - Date.now();
        if (!(remaining > 0)) return;
        const timer = setTimeout(() => refresh((n) => n + 1), remaining);
        return () => clearTimeout(timer);
    }, [expiresAt]);

    let status = "unknown";
    if (unavailable || reading?.status === "unavailable")
        status = "unavailable";
    else if (
        expiresAt > Date.now() &&
        Object.hasOwn(speedColors, reading.status)
    )
        status = reading.status;

    return (
        <span
            title={t("modelPicker.speedHelp")}
            className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${speedColors[status] || neutralSpeedColor}`}
        >
            {t(`modelPicker.speed.${status === "quick" ? "fast" : status}`)}
        </span>
    );
}

export default function ModelPicker({
    models = [],
    value,
    onChange,
    disabled,
    id,
}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const listId = useId();
    const [open, setOpen] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [search, setSearch] = useState("");
    const [scroll, setScroll] = useState({ overflow: false, moreBelow: false });
    const [scrollElement, setScrollElement] = useState(null);
    const gridRef = useRef(null);
    const { data: performance = {} } = useModelPerformance(open);
    const selected = models.find((m) => m.modelId === value);
    const name = (m) =>
        m?.modelId === "cortex-agent-chat"
            ? t("modelPicker.automatic")
            : t(m?.displayName || m?.modelId || value || "Model");
    const visible = pickerModels(models, value, showAll, search);
    const hasMore = models.some((m) => m.pickerFeatured === false);
    const updateScroll = useCallback(() => {
        const list = scrollElement;
        if (!list) return;
        const overflow = list.scrollHeight > list.clientHeight + 2;
        const moreBelow =
            list.scrollHeight - list.clientHeight - list.scrollTop > 2;
        setScroll((previous) =>
            previous.overflow === overflow && previous.moreBelow === moreBelow
                ? previous
                : { overflow, moreBelow },
        );
    }, [scrollElement]);

    useEffect(() => {
        if (!open) return;
        updateScroll();
        const observer =
            typeof ResizeObserver !== "undefined"
                ? new ResizeObserver(updateScroll)
                : null;
        if (scrollElement) observer?.observe(scrollElement);
        if (gridRef.current) observer?.observe(gridRef.current);
        window.addEventListener("resize", updateScroll);
        return () => {
            observer?.disconnect();
            window.removeEventListener("resize", updateScroll);
        };
    }, [open, models, showAll, search, scrollElement, updateScroll]);

    const moveFocus = (event) => {
        if (
            ![
                "ArrowDown",
                "ArrowUp",
                "ArrowLeft",
                "ArrowRight",
                "Home",
                "End",
            ].includes(event.key)
        )
            return;
        const options = [
            ...event.currentTarget.querySelectorAll(
                '[role="option"]:not(:disabled)',
            ),
        ];
        if (!options.length) return;
        const index = options.indexOf(document.activeElement);
        const columns = Math.max(
            1,
            getComputedStyle(gridRef.current).gridTemplateColumns.split(" ")
                .length,
        );
        const hasAutomatic = options[0]?.dataset.automatic === "true";
        let next = index;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = options.length - 1;
        else if (event.key === "ArrowDown")
            next = hasAutomatic && index === 0 ? 1 : index + columns;
        else if (event.key === "ArrowUp")
            next = hasAutomatic && index <= columns ? 0 : index - columns;
        else
            next =
                index +
                ((event.key === "ArrowRight") === (direction !== "rtl")
                    ? 1
                    : -1);
        event.preventDefault();
        options[Math.max(0, Math.min(options.length - 1, next))]?.focus();
    };

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) {
                    setSearch("");
                    setShowAll(false);
                    setScroll({ overflow: false, moreBelow: false });
                }
            }}
        >
            <PopoverTrigger asChild>
                <button
                    id={id}
                    type="button"
                    role="combobox"
                    aria-label={t("Model")}
                    aria-expanded={open}
                    aria-controls={listId}
                    disabled={disabled || !models.length}
                    className="flex min-h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-start text-sm font-medium text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                >
                    <span className="truncate">{name(selected)}</span>
                    <ChevronDown
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400"
                    />
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                side="top"
                collisionPadding={8}
                dir={direction}
                className="flex w-[min(35rem,calc(100vw-1rem))] max-h-[min(38rem,var(--radix-popover-content-available-height))] flex-col overflow-hidden rounded-xl p-0 text-start data-[state=open]:animate-none data-[state=closed]:animate-none"
            >
                <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-3 py-1.5 dark:border-gray-700">
                    <Search
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500"
                    />
                    <input
                        aria-label={t("modelPicker.search")}
                        placeholder={t("modelPicker.search")}
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "ArrowDown") {
                                event.preventDefault();
                                scrollElement
                                    ?.querySelector(
                                        '[role="option"]:not(:disabled)',
                                    )
                                    ?.focus();
                            }
                        }}
                        className="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-500 dark:text-gray-100 dark:placeholder:text-gray-400"
                    />
                    {hasMore && (
                        <button
                            type="button"
                            aria-pressed={showAll}
                            onClick={() => setShowAll(!showAll)}
                            className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-medium text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-gray-700"
                        >
                            {t(
                                showAll
                                    ? "modelPicker.featured"
                                    : "modelPicker.allModels",
                            )}
                        </button>
                    )}
                </div>
                <div
                    ref={setScrollElement}
                    id={listId}
                    role="listbox"
                    aria-label={t("Model")}
                    onScroll={updateScroll}
                    onKeyDown={moveFocus}
                    className={`${styles.scrollArea} min-h-0 max-h-[min(28rem,60dvh)] shrink overflow-y-auto overscroll-contain p-1.5`}
                >
                    <div
                        ref={gridRef}
                        className="grid grid-cols-1 gap-0.5 sm:grid-cols-2"
                    >
                        {visible.map((model) => (
                            <button
                                key={model.modelId}
                                type="button"
                                role="option"
                                data-automatic={model.isModelGroup || undefined}
                                aria-selected={model.modelId === value}
                                disabled={
                                    disabled || model.isAvailable === false
                                }
                                onClick={() => {
                                    onChange(model.modelId);
                                    setOpen(false);
                                    setSearch("");
                                    setShowAll(false);
                                    setScroll({
                                        overflow: false,
                                        moreBelow: false,
                                    });
                                }}
                                className={`flex min-h-10 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-start text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-50 ${model.isModelGroup ? "sm:col-span-2" : ""} ${model.modelId === value ? "bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-100" : "text-gray-800 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700"}`}
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate">
                                        {name(model)}
                                    </span>
                                    {model.isModelGroup && (
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {t("modelPicker.automaticHint")}
                                        </span>
                                    )}
                                </span>
                                <ModelSpeed
                                    reading={performance[model.modelId]}
                                    unavailable={model.isAvailable === false}
                                />
                                <Check
                                    aria-hidden="true"
                                    className={`h-3.5 w-3.5 shrink-0 ${model.modelId === value ? "opacity-100" : "opacity-0"}`}
                                />
                            </button>
                        ))}
                    </div>
                    {!visible.length && (
                        <p className="p-3 text-sm text-gray-500 dark:text-gray-400">
                            {t("modelPicker.empty")}
                        </p>
                    )}
                </div>
                {scroll.overflow && (
                    <button
                        type="button"
                        aria-controls={listId}
                        onClick={() => {
                            const list = scrollElement;
                            if (!list) return;
                            list.scrollTo({
                                top: scroll.moreBelow
                                    ? list.scrollTop + list.clientHeight * 0.8
                                    : 0,
                                behavior: "smooth",
                            });
                        }}
                        className="flex min-h-10 shrink-0 items-center justify-center gap-1 border-t border-gray-200 bg-gray-50 px-3 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                        {t(
                            scroll.moreBelow
                                ? "modelPicker.scrollMore"
                                : "modelPicker.backToTop",
                        )}
                        {scroll.moreBelow ? (
                            <ChevronDown
                                aria-hidden="true"
                                className="h-4 w-4"
                            />
                        ) : (
                            <ChevronUp aria-hidden="true" className="h-4 w-4" />
                        )}
                    </button>
                )}
            </PopoverContent>
        </Popover>
    );
}
