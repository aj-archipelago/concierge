import { useApolloClient, gql } from "@apollo/client";
import { useQuery } from "@tanstack/react-query";

const MODEL_PERFORMANCE = gql`
    query ModelPerformance {
        sys_model_metadata(category: "chat", includePerformance: true) {
            result
        }
    }
`;

export function useModelPerformance(enabled) {
    const client = useApolloClient();
    return useQuery({
        queryKey: ["modelPerformance"],
        queryFn: async () => {
            const { data } = await client.query({
                query: MODEL_PERFORMANCE,
                fetchPolicy: "network-only",
            });
            const catalog = JSON.parse(data.sys_model_metadata.result);
            return Object.fromEntries(
                (catalog.models || []).map((m) => [
                    m.modelId,
                    m.responsiveness,
                ]),
            );
        },
        enabled,
        staleTime: 30000,
        refetchInterval: enabled ? 30000 : false,
        retry: false,
    });
}
