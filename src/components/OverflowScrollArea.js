"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import classNames from "../../app/utils/class-names";

export default function OverflowScrollArea({
    children,
    label,
    className,
    viewportClassName,
}) {
    const { t } = useTranslation();
    const viewport = useRef(null);
    const content = useRef(null);
    const [hasMore, setHasMore] = useState(false);
    const updateOverflow = () => {
        const el = viewport.current;
        if (el)
            setHasMore(el.scrollHeight - el.clientHeight - el.scrollTop > 2);
    };

    useEffect(() => {
        updateOverflow();
        const observer = new ResizeObserver(updateOverflow);
        observer.observe(viewport.current);
        observer.observe(content.current);
        return () => observer.disconnect();
    }, []);

    return (
        <div className={classNames("flex min-h-0 min-w-0 flex-col", className)}>
            <div
                ref={viewport}
                role="region"
                aria-label={label}
                tabIndex={0}
                onScroll={updateOverflow}
                className={classNames(
                    "min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500",
                    "[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-400 dark:[&::-webkit-scrollbar-thumb]:bg-gray-500",
                    viewportClassName,
                )}
                style={{ scrollbarGutter: "stable", scrollbarWidth: "thin" }}
            >
                <div ref={content}>{children}</div>
            </div>
            {hasMore && (
                <button
                    type="button"
                    onClick={() =>
                        viewport.current?.scrollBy({
                            top: viewport.current.clientHeight * 0.75,
                            behavior: "smooth",
                        })
                    }
                    className="flex min-h-10 shrink-0 items-center justify-center gap-1 border-t border-gray-200 bg-gray-50 px-3 text-xs font-medium text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                >
                    {t("Scroll for more")}
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}
