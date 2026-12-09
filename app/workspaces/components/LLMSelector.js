import ModelPicker from "../../../src/components/ModelPicker";
import { useContext, useEffect } from "react";
import { useChatModels } from "../../queries/modelMetadata";
import { LanguageContext } from "../../../src/contexts/LanguageProvider";

export default function LLMSelector({
    value,
    onChange,
    defaultModelIdentifier,
    disabled = false,
}) {
    const { data: chatModels, isLoading } = useChatModels();
    const { direction } = useContext(LanguageContext);

    useEffect(() => {
        if (chatModels && chatModels.length > 0 && !value) {
            const defaultModel = chatModels.find((m) =>
                defaultModelIdentifier
                    ? m.modelId === defaultModelIdentifier
                    : m.isDefault,
            );
            if (defaultModel) {
                onChange(defaultModel.modelId);
            } else if (chatModels.length > 0) {
                onChange(chatModels[0].modelId);
            }
        }
    }, [chatModels, value, onChange, defaultModelIdentifier]);

    if (isLoading) return null;

    return (
        <div dir={direction}>
            <ModelPicker
                models={chatModels}
                value={value}
                onChange={onChange}
                disabled={disabled}
            />
        </div>
    );
}
