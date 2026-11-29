import { useNavigate } from "@tanstack/react-router";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient, apiErrorCode } from "../lib/api-client";
import { apiErrorException } from "../lib/api-error-exception";
import { LOCAL_HOST, refKey } from "../lib/session-keys";
import { addRendererExceptionStep, captureRendererEvent, captureRendererException } from "../lib/telemetry";
import { useSidebarOrderStore } from "../stores/sidebar-order-store";
import { useUiStore } from "../stores/ui-store";
import type { WorkspaceSummary } from "../types/workspace";
import {
	applyOptimisticProjectRemovals,
	clearOptimisticProjectRemoval,
	isOptimisticallyRemovedProject,
	trackOptimisticProjectRemoval,
} from "./optimistic-project-removals";
import { useLatestCallback } from "./useStable";
import { workspaceQueryKey } from "./useWorkspaceQuery";

/** How long the error toast for a failed removal stays, so there is time to press Retry. */
export const PROJECT_REMOVE_ERROR_TOAST_MS = 12_000;

type RemoveTarget = {
	workspace: WorkspaceSummary;
	/** The list the project lives in. */
	cacheKey: readonly unknown[];
};

const telemetryContext = (projectId: string) => ({
	source: "project-remove",
	operation: "project_remove",
	surface: "project_board",
	project_id: projectId,
});

/** Whether a listed project is the row the user removed. */
export function isRemoveTarget(workspace: WorkspaceSummary, projectId: string): boolean {
	return workspace.id === projectId;
}

/** Put a removed item back at its old index, unless a newer read already has it. */
function reinsert<T extends { id: string }>(current: T[] | undefined, item: T, index: number): T[] | undefined {
	if (!current || current.some((candidate) => candidate.id === item.id)) return current;
	const next = [...current];
	next.splice(Math.min(index, next.length), 0, item);
	return next;
}

/** Whether the lists the server last returned still have the project. */
function serverStillLists(queryClient: QueryClient, { workspace, cacheKey }: RemoveTarget): boolean {
	return queryClient.getQueryData<WorkspaceSummary[]>(cacheKey)?.some((item) => item.id === workspace.id) === true;
}

/**
 * Refetch the project's lists. Only the project lists decide the result: false
 * when one of them could not be read. Session lists refresh beside them, and
 * their failure does not make a removed project look present.
 */
async function refetchLists(queryClient: QueryClient, { cacheKey }: RemoveTarget): Promise<boolean> {
	try {
		await queryClient.refetchQueries({ queryKey: cacheKey, exact: true }, { throwOnError: true });
		return true;
	} catch {
		return false;
	}
}

/**
 * Removes a project optimistically. On confirm the project leaves every list
 * at once (the sidebar, board, Artifacts, archive, Cmd+K, pins) and a toast
 * says so; the daemon's teardown runs in the background. A failed removal
 * puts the project back and offers Retry.
 *
 * `findWorkspace` reads the project as shown now (match it with
 * `isRemoveTarget`); `isViewing` says whether the
 * open route is the project or one of its sessions, which is left first so the
 * page never renders a project that is gone.
 */
export function useRemoveProject({ findWorkspace, isViewing }: {
	findWorkspace: (projectId: string) => WorkspaceSummary | undefined;
	isViewing: (workspace: WorkspaceSummary) => boolean;
}): (projectId: string) => void {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	const remove = useLatestCallback((projectId: string): void => {
		const workspace = findWorkspace(projectId);
		if (!workspace || isOptimisticallyRemovedProject(projectId, false)) return;
		void removeOptimistically(workspace);
	});

	const sendRemove = async ({ workspace }: RemoveTarget): Promise<void> => {
		const client = apiClient;
		const { error } = await client.DELETE("/api/v1/projects/{id}", { params: { path: { id: workspace.id } } });
		if (error) throw Object.assign(apiErrorException(error), { code: apiErrorCode(error) });
	};

	const removeOptimistically = async (workspace: WorkspaceSummary): Promise<void> => {
		const { showGlobalToast } = useUiStore.getState();
		const { id: projectId, name } = workspace;
		const target: RemoveTarget = {
			workspace,
			cacheKey: workspaceQueryKey,
		};
		const toastKey = `project-remove:${refKey({ host: LOCAL_HOST, id: projectId })}`;
		const showFailure = (message: string) => showGlobalToast(t("shell.couldNotRemoveProjectNamed", { name }), message, {
			tone: "error",
			dismissible: true,
			durationMs: PROJECT_REMOVE_ERROR_TOAST_MS,
			dedupeKey: toastKey,
			action: { label: t("shell.removeProjectRetry"), run: () => remove(projectId) },
		});
		void addRendererExceptionStep("Project removal requested", telemetryContext(projectId));

		// Leave a page that shows the project before it disappears, so the page
		// never renders a project or session that no longer exists. Replace, so
		// Back does not return to it either.
		if (isViewing(workspace)) {
			try {
				await navigate({ to: "/", replace: true });
			} catch {
				// The removal still proceeds; the route falls back on its own.
			}
		}

		// Snapshot for rollback, then drop the project from every list. The
		// tombstone keeps polls and events that land mid-teardown from bringing
		// it back.
		const previous = queryClient.getQueryData<WorkspaceSummary[]>(target.cacheKey);
		const snapshotIndex = previous?.findIndex((item) => item.id === projectId) ?? -1;
		const snapshot = snapshotIndex >= 0 ? previous?.[snapshotIndex] : undefined;
		trackOptimisticProjectRemoval(projectId, false);
		queryClient.setQueryData<WorkspaceSummary[]>(target.cacheKey, (current) => current && applyOptimisticProjectRemovals(current));
		showGlobalToast(t("shell.projectRemoved", { name }), undefined, { tone: "success", dedupeKey: toastKey });

		const unpin = () => {
			// Project ids come from the folder name, so a stale pin would come back
			// if the same folder is added again.
			useSidebarOrderStore.getState().setProjectPinned(projectId, false);
		};

		try {
			await sendRemove(target);
		} catch (cause) {
			const failure = cause instanceof Error ? cause : new Error(t("shell.couldNotRemoveProject"));
			void captureRendererException(failure, telemetryContext(projectId));
			clearOptimisticProjectRemoval(projectId, false);
			// The server decides: a teardown that finished after the request gave
			// up has removed the project, and putting it back would be wrong.
			const read = await refetchLists(queryClient, target);
			if (read && !serverStillLists(queryClient, target)) {
				unpin();
				return;
			}
			if (snapshot) {
				queryClient.setQueryData<WorkspaceSummary[]>(target.cacheKey, (current) => reinsert(current, snapshot, snapshotIndex));
			}
			showFailure(failure.message || t("shell.couldNotRemoveProject"));
			return;
		}

		void captureRendererEvent("ao.projects.removed", { project_id: projectId });
		unpin();
		const read = await refetchLists(queryClient, target);
		// The tombstone ends once a read made after the response no longer has
		// the project; without that read, a list requested before the removal
		// could still bring it back, so it stays hidden. Adding the same folder
		// again clears it.
		if (read && !serverStillLists(queryClient, target)) clearOptimisticProjectRemoval(projectId);
	};

	return remove;
}
