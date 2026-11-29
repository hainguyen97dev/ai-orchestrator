import { apiClient } from "../lib/api-client";
import { useQuery } from "@tanstack/react-query";
import type { ApprovalMode } from "../types/conversation";

/** The permission modes the picked chat agent runs in, strictest first, as the daemon reports them without starting anything. */
export function useChatPermissionModesQuery(pendingHarness: string | undefined) {
	return useQuery({
		queryKey: ["chat-permission-modes", "", pendingHarness ?? ""],
		queryFn: async () => {
			const { data, error } = await apiClient.GET("/api/v1/agents/chat/permission-modes", {
				params: { query: { agents: pendingHarness ?? "" } },
			});
			if (error) throw error;
			return new Map(data.agents.map((entry) => [entry.agent, entry.modes as ApprovalMode[]]));
		},
		enabled: Boolean(pendingHarness),
		staleTime: 60_000,
		// An agent whose check had not finished (just after daemon start) is left out; ask
		// again for about half a minute to pick up a completed readiness check.
		refetchInterval: (query) => pendingHarness && query.state.data && !query.state.data.has(pendingHarness) && query.state.dataUpdateCount < 10 ? 3_000 : false,
	});
}

/** Existing Chat switches consume the catalog; new launches also need its loading state. */
export function useChatPermissionModes(pendingHarness: string | undefined) {
	return useChatPermissionModesQuery(pendingHarness).data;
}
