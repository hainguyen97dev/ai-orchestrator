import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useRestoreSession } from "../hooks/useRestoreSession";
import { useWorkspaceQuery } from "../hooks/useWorkspaceQuery";
import { useUiStore } from "../stores/ui-store";
import type { WorkspaceSummary } from "../types/workspace";
import { useNavigateToSession } from "./navigate-to-session";
import { parseArtifactLink, parseSessionLink, resolveSessionLink } from "./session-links";

export type SessionLinkSource = {
	ready: boolean;
	isLoading: boolean;
	isError: boolean;
	workspaces: WorkspaceSummary[];
};

export function useSessionLinkSource(): SessionLinkSource {
	const query = useWorkspaceQuery();
	return { ready: query.isSuccess, isLoading: query.isLoading, isError: query.isError, workspaces: query.data ?? [] };
}

export function useSessionLinkNavigation(): (url: string) => boolean {
	const source = useSessionLinkSource();
	const navigateToSession = useNavigateToSession();
	const showGlobalToast = useUiStore((state) => state.showGlobalToast);
	const requestWorkspaceFileOpen = useUiStore((state) => state.requestWorkspaceFileOpen);
	const restoreSession = useRestoreSession();
	const queryClient = useQueryClient();
	return useCallback((url: string) => {
		const artifact = parseArtifactLink(url);
		const target = parseSessionLink(url) ?? artifact;
		if (!target) {
			showGlobalToast("This Orchestrator-managed session link is malformed or unsupported.", undefined, {
				tone: "error",
				placement: "top-center",
				dismissible: true,
				dedupeKey: "session-link:error",
			});
			return false;
		}
		if (!source.ready) {
			showGlobalToast(`Orchestrator could not verify that session. Check the daemon connection and try again.`, undefined, {
				tone: "error",
				placement: "top-center",
				dismissible: true,
				dedupeKey: "session-link:error",
			});
			return false;
		}
		const resolved = resolveSessionLink(url, source.workspaces);
		if (!resolved) {
			showGlobalToast("That session is missing or is not accessible in this Orchestrator workspace.", undefined, {
				tone: "error",
				placement: "top-center",
				dismissible: true,
				dedupeKey: "session-link:error",
			});
			return false;
		}
		const mutationKey = ["resume-agent", "local", resolved.sessionId];
		if (resolved.isTerminated && !artifact && queryClient.isMutating({ mutationKey }) === 0) {
			void queryClient.getMutationCache().build(queryClient, {
				mutationKey,
				mutationFn: async () => {
					const result = await restoreSession(resolved.sessionId);
					if (result.status !== "success") throw new Error(result.message);
				},
			}).execute(undefined).catch((error: unknown) => {
				showGlobalToast(error instanceof Error ? error.message : "Unable to restore session", undefined, {
					tone: "error",
					placement: "top-center",
					dismissible: true,
					dedupeKey: `session-link:${resolved.projectId}:${resolved.sessionId}`,
				});
			});
		}
		if (artifact) requestWorkspaceFileOpen(resolved.sessionId, artifact.path, "artifact");
		navigateToSession(resolved.projectId, resolved.sessionId);
		return true;
	}, [navigateToSession, queryClient, requestWorkspaceFileOpen, restoreSession, showGlobalToast, source]);
}
