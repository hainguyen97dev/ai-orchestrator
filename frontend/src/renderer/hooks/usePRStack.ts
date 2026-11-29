import { apiClient } from "../lib/api-client";
import { apiErrorException } from "../lib/api-error-exception";
import { useQuery } from "@tanstack/react-query";
import { usesPreviewWorkspaceData as usePreviewData } from "../lib/preview-mode";
import type { PRStackInfo } from "../lib/pr-stack";
import type { SessionPRSummary } from "./useSessionScmSummary";

export const prStackQueryKey = (url: string) => ["pr-stack", "local", url] as const;

/**
 * Where a PR sits in its provider's stack, read while something on screen needs
 * it. GitHub is the only provider with stacks. A failed read shows no stack
 * rather than an error: the PR itself is still fine, and merging re-checks.
 */
export function usePRStack(pr: SessionPRSummary, enabled = true) {
	return useQuery({
		queryKey: prStackQueryKey(pr.url),
		enabled: enabled && !usePreviewData && Boolean(pr.url) && pr.provider === "github",
		staleTime: 60_000,
		refetchInterval: 60_000,
		// Merge waits on this read, and the next interval tries again anyway.
		retry: false,
		queryFn: async (): Promise<PRStackInfo> => {
			const { data, error } = await apiClient.GET("/api/v1/prs/{id}/stack", {
				params: { path: { id: String(pr.number) }, query: { prUrl: pr.url } },
			});
			if (error) throw apiErrorException(error);
			return data ?? {};
		},
	});
}
