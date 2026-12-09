"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Home } from "lucide-react";
import {
    Popover,
    PopoverContent,
    PopoverPortal,
    PopoverTrigger,
} from "@/components/ui/popover";
import { LanguageContext } from "../contexts/LanguageProvider";
import { ThemeContext } from "../contexts/ThemeProvider";
import config from "../../config";
import { cn } from "@/lib/utils";

export default function SidebarBrand({ collapsed, onOpenChange }) {
    const { t } = useTranslation();
    const { language, direction } = useContext(LanguageContext);
    const { theme } = useContext(ThemeContext);
    const { getLogo, getSidebarLogo, siteTitle } = config.global;
    const [open, setOpen] = useState(false);
    const [portalContainer, setPortalContainer] = useState(null);
    const pathname = usePathname();
    const previousPathname = useRef(pathname);
    const handleOpenChange = useCallback(
        (nextOpen) => {
            setOpen(nextOpen);
            onOpenChange?.(nextOpen);
        },
        [onOpenChange],
    );

    useEffect(() => {
        if (previousPathname.current !== pathname) {
            previousPathname.current = pathname;
            if (open) handleOpenChange(false);
        }
    }, [pathname, open, handleOpenChange]);

    return (
        <div
            ref={setPortalContainer}
            className="-mx-5 flex h-16 shrink-0 items-center border-b border-gray-200 px-2 dark:border-gray-700"
        >
            <Popover open={open} onOpenChange={handleOpenChange}>
                <PopoverTrigger
                    aria-label={t("About {{name}}", { name: siteTitle })}
                    title={t("About {{name}}", { name: siteTitle })}
                    className={cn(
                        "flex min-w-10 items-center rounded-lg text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-gray-100",
                        collapsed
                            ? "h-14 flex-col justify-center gap-0"
                            : "h-10 gap-2",
                    )}
                >
                    <img
                        src={getLogo(language, theme)}
                        alt=""
                        className="mx-1 h-8 w-8 shrink-0 object-contain"
                    />
                    <span
                        className={cn(
                            "font-medium",
                            collapsed ? "text-[10px] leading-4" : "text-sm",
                        )}
                    >
                        {t(siteTitle)}
                    </span>
                </PopoverTrigger>
                {/* Catch clicks over embedded apps, which cannot bubble out of an iframe. */}
                <PopoverPortal container={portalContainer}>
                    <div
                        aria-hidden="true"
                        data-testid="sidebar-about-dismiss"
                        className="fixed inset-0 z-50"
                    />
                </PopoverPortal>
                <PopoverContent
                    container={portalContainer}
                    dir={direction}
                    aria-label={t("About {{name}}", { name: siteTitle })}
                    side="bottom"
                    align="start"
                    sideOffset={8}
                    collisionPadding={8}
                    className="w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border-gray-200/80 p-0 shadow-xl shadow-gray-950/10 dark:border-gray-700 dark:shadow-black/25"
                >
                    <div className="flex items-start gap-3 px-5 pb-4 pt-5">
                        <img
                            src={getLogo(language, theme)}
                            alt=""
                            className="h-11 w-11 shrink-0 object-contain"
                        />
                        {getSidebarLogo(language)}
                    </div>
                    <div className="mx-5 border-t border-gray-100 dark:border-gray-700/70" />
                    <div className="p-2">
                        <Link
                            href="/"
                            onClick={() => handleOpenChange(false)}
                            className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-gray-200 dark:hover:bg-gray-700/60"
                        >
                            <Home
                                className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400"
                                aria-hidden="true"
                            />
                            {t("Home")}
                            <ArrowRight
                                className={cn(
                                    "ms-auto h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500",
                                    direction === "rtl" && "rotate-180",
                                )}
                                aria-hidden="true"
                            />
                        </Link>
                    </div>
                </PopoverContent>
            </Popover>
        </div>
    );
}
