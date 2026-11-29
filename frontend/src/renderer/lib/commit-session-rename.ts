import type { QueryClient } from "@tanstack/react-query";
import { appI18n } from "../i18n";
import { beginOptimisticRename, queueRenameWrite, settleOptimisticRename } from "../hooks/optimistic-renames";
import { sessionRenameKey } from "../hooks/optimistic-session-titles";
import { workspaceQueryKey } from "../hooks/useWorkspaceQuery";
import { useUiStore } from "../stores/ui-store";
import type { WorkspaceSession, WorkspaceSummary } from "../types/workspace";
import { renameSession } from "./rename-session";

export type SessionRenameTarget = Pick<WorkspaceSession, "id" | "title" | "cloud">;

function renamedInWorkspaces(workspaces: WorkspaceSummary[] | undefined, target: SessionRenameTarget, title: string) {
	if (!workspaces) return workspaces;
	let changed = false;
	const next = workspaces.map((workspace) => {
		if (!workspace.sessions.some((session) => session.id === target.id && session.title !== title)) return workspace;
		changed = true;
		return { ...workspace, sessions: workspace.sessions.map((session) => (session.id === target.id ? { ...session, title } : session)) };
	});
	return changed ? next : workspaces;
}

/**
 * Puts `title` on the session in every cached list that shows it. An explicit
 * name hides the terminal program's title on the daemon, so it does here too.
 */
function writeSessionTitle(queryClient: QueryClient, target: SessionRenameTarget, title: string) {
	// The local lists hold only the shown title, so writing it back is exact.
	queryClient.setQueryData<WorkspaceSummary[]>(workspaceQueryKey, (current) => renamedInWorkspaces(current, target, title));
	queryClient.setQueryData<WorkspaceSession | undefined>(["session", target.id], (current) =>
		current && current.title !== title ? { ...current, title } : current);
}

function refreshSessionLists(queryClient: QueryClient): Promise<unknown> {
	return queryClient.invalidateQueries({ queryKey: workspaceQueryKey });
}

export type CommitSessionRenameOptions = {
	/** Reads the caller's lists again after the rename lands, in place of the default. */
	refresh?: () => unknown;
};

/**
 * Renames a session optimistically: the new title shows in every list and tab
 * from the commit that calls this (synchronously, before any await), stays
 * through slow answers and reads begun earlier, and a newer rename always wins
 * over an older one's answer (the requests go out in order). A failure rolls
 * back only its own title and says so in a toast. Resolves true once this rename is stored.
 */
export async function commitSessionRename(
	queryClient: QueryClient | null,
	session: SessionRenameTarget,
	name: string,
	options: CommitSessionRenameOptions = {},
): Promise<boolean> {
	const displayName = name.trim();
	if (!displayName || displayName === session.title) return false;
	const key = sessionRenameKey(session);
	const token = beginOptimisticRename(key, displayName, session.title);
	if (queryClient) writeSessionTitle(queryClient, session, displayName);
	try {
		// After any earlier rename of this session, so the newest is the one stored.
		const stored = await queueRenameWrite(key, async () => {
			await renameSession(session.id, displayName);
			return displayName;
		});
		// The name the server kept covers older reads and is the rollback point.
		const settled = settleOptimisticRename(key, token, true, stored);
		if (settled?.latest) {
			if (queryClient && stored !== displayName) writeSessionTitle(queryClient, session, stored);
			await Promise.all([
				options.refresh?.(),
				queryClient && !options.refresh ? refreshSessionLists(queryClient) : undefined,
			]);
		}
		return true;
	} catch (error) {
		console.error("Failed to rename session:", error);
		const settled = settleOptimisticRename(key, token, false);
		// A newer rename still showing makes this failure moot for what is on screen.
		if (settled?.latest) {
			if (queryClient) {
				writeSessionTitle(queryClient, session, settled.title);
				void refreshSessionLists(queryClient);
			}
			useUiStore.getState().showGlobalToast(
				appI18n.t("shell.renameFailed", { name: displayName }),
				error instanceof Error ? error.message : undefined,
				"error",
			);
		}
		return false;
	}
}
