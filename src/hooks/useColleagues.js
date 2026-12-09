import { useContext } from "react";
import { CurrentUserContext } from "../App";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApolloClient } from "@apollo/client";
import { SYS_GET_ENTITIES } from "../graphql";
import axios from "axios";
import { queueAssistantSave } from "../utils/pendingModelSaves";
export function useAssistantDirectory({ enabled = true, ...options } = {}) {
    const user = useContext(CurrentUserContext);
    return useQuery({
        queryKey: ["colleagues", user?._id, options],
        queryFn: async ({ signal }) => {
            const fetchPage = async (pageOptions) => {
                const params = new URLSearchParams();
                for (const [key, value] of Object.entries(pageOptions)) {
                    if (value !== undefined && value !== null)
                        params.set(
                            key,
                            Array.isArray(value)
                                ? value.join(",")
                                : String(value),
                        );
                }
                return (
                    await axios.get(`/api/colleagues?${params}`, { signal })
                ).data;
            };
            if (!options.ids || options.ids.length <= 100)
                return fetchPage(options);
            // References already visible in task/inbox history may span more
            // than one page. Resolve them in bounded batches, never a full scan.
            const colleagues = [];
            for (let offset = 0; offset < options.ids.length; offset += 100) {
                signal.throwIfAborted();
                const page = await fetchPage({
                    ...options,
                    ids: options.ids.slice(offset, offset + 100),
                    limit: 100,
                });
                colleagues.push(...page.colleagues);
            }
            return { colleagues, total: colleagues.length, nextOffset: null };
        },
        staleTime: 15000,
        enabled: enabled && (!options.ids || options.ids.length > 0),
    });
}
export function useColleagues(options = {}) {
    const query = useAssistantDirectory(options);
    return { ...query, page: query.data, data: query.data?.colleagues };
}
export function useAssistant(id) {
    const user = useContext(CurrentUserContext);
    return useQuery({
        queryKey: ["assistant", user?._id, id],
        queryFn: async ({ signal }) =>
            (
                await axios.get(`/api/colleagues/${encodeURIComponent(id)}`, {
                    signal,
                })
            ).data,
        enabled: Boolean(id),
        staleTime: 15000,
        retry: false,
    });
}
export function useSaveColleague() {
    const client = useQueryClient();
    const apollo = useApolloClient();
    const updateCachedEntity = (id, values) => {
        client.setQueriesData({ queryKey: ["colleagues"] }, (page) =>
            page?.colleagues
                ? {
                      ...page,
                      colleagues: page.colleagues.map((entity) =>
                          entity.id === id ? { ...entity, ...values } : entity,
                      ),
                  }
                : page,
        );
        client.setQueriesData({ queryKey: ["assistant"] }, (entity) =>
            entity?.id === id ? { ...entity, ...values } : entity,
        );
    };
    const mutation = useMutation({
        mutationFn: async ({ id, ...settings }) =>
            (
                await (id
                    ? axios.patch(`/api/colleagues/${id}`, settings)
                    : axios.post("/api/colleagues", settings))
            ).data,
        onMutate: async ({ id, ...settings }) => {
            if (!id) return;
            await Promise.all([
                client.cancelQueries({ queryKey: ["colleagues"] }),
                client.cancelQueries({ queryKey: ["assistant"] }),
            ]);
            const snapshots = [
                ...client.getQueriesData({ queryKey: ["colleagues"] }),
                ...client.getQueriesData({ queryKey: ["assistant"] }),
            ];
            updateCachedEntity(id, settings);
            return { id, snapshots };
        },
        onError: (_error, _variables, context) => {
            // Restore only this assistant, preserving concurrent updates to others.
            for (const [key, old] of context?.snapshots || []) {
                client.setQueryData(key, (current) => {
                    if (current?.colleagues)
                        return {
                            ...current,
                            colleagues: current.colleagues.map((e) =>
                                e.id === context.id
                                    ? old?.colleagues?.find(
                                          (v) => v.id === e.id,
                                      ) || e
                                    : e,
                            ),
                        };
                    return current?.id === context.id ? old : current;
                });
            }
        },
        onSuccess: async (entity, variables) => {
            if (variables.id && entity) {
                await Promise.all([
                    client.cancelQueries({ queryKey: ["colleagues"] }),
                    client.cancelQueries({ queryKey: ["assistant"] }),
                ]);
                updateCachedEntity(variables.id, entity);
            }
            client.invalidateQueries({ queryKey: ["colleagues"] });
            client.invalidateQueries({ queryKey: ["assistant"] });
            client.invalidateQueries({ queryKey: ["currentUser"] });
            // Chat uses Apollo, not React Query. Evict inactive listings too,
            // so navigating to a chat cannot revive a pre-creation snapshot.
            try {
                void apollo
                    .refetchQueries({
                        include: [SYS_GET_ENTITIES],
                        updateCache(cache) {
                            cache.evict({ fieldName: "sys_get_entities" });
                        },
                    })
                    .catch((error) =>
                        console.warn(
                            "Could not refresh the chat entity list",
                            error,
                        ),
                    );
            } catch (error) {
                console.warn("Could not refresh the chat entity list", error);
            }
        },
    });
    return {
        ...mutation,
        mutateAsync: (variables) =>
            queueAssistantSave(variables.id, () =>
                mutation.mutateAsync(variables),
            ),
    };
}
