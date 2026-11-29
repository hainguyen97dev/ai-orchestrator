import type { PROpener } from "@aoagents/product-ui";
import { useQuery } from "@tanstack/react-query";
import type { components } from "../../api/schema";
import { apiClient } from "../lib/api-client";
import { LOCAL_HOST } from "../lib/session-keys";

// openedBy only comes from AO Cloud, which names the person behind a PR its
// GitHub App opened for them.
export type SessionPRSummary = components["schemas"]["SessionPRSummary"] & { openedBy?: PROpener };
export type SessionPRReference = components["schemas"]["SessionPRReference"];

export const sessionScmSummaryQueryKey = (sessionId?: string) =>
	sessionId ? (["session-scm-summary", LOCAL_HOST, sessionId] as const) : (["session-scm-summary"] as const);

export async function fetchSessionScmSummary(sessionId: string) {
	const { data, error } = await (apiClient).GET("/api/v1/sessions/{sessionId}/pr", {
		params: { path: { sessionId } },
	});
	if (error) throw error;
	return { prs: data?.prs ?? [], linkedPrs: data?.linkedPrs ?? [] };
}

export function sessionScmSummaryQueryOptions(sessionId: string) {
	return {
		queryKey: sessionScmSummaryQueryKey(sessionId),
		enabled: Boolean(sessionId),
		queryFn: () => fetchSessionScmSummary(sessionId),
		retry: 1,
	};
}

export function useSessionScmSummary(sessionId?: string, enabled = true) {
	return useQuery({
		queryKey: sessionScmSummaryQueryKey(sessionId),
		enabled: enabled && Boolean(sessionId),
		queryFn: () => fetchSessionScmSummary(sessionId!),
		retry: 1,
	});
}
