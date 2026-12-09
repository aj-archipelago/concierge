import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import { LanguageContext } from "../../contexts/LanguageProvider";

export default function MediaAvailabilityNotice({
    modelUnavailable = false,
    onChooseModel,
}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    return (
        <div
            role="status"
            dir={direction}
            className="flex shrink-0 items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-start text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
                <p className="font-medium">{t("mediaAvailability.title")}</p>
                <p>
                    {t(
                        modelUnavailable
                            ? "mediaAvailability.modelUnavailable"
                            : "mediaAvailability.description",
                    )}
                </p>
                {modelUnavailable && onChooseModel && (
                    <button
                        type="button"
                        onClick={onChooseModel}
                        className="min-h-10 text-start font-medium underline underline-offset-2"
                    >
                        {t("mediaAvailability.chooseModel")}
                    </button>
                )}
            </div>
        </div>
    );
}
