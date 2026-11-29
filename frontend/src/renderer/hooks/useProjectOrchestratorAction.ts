import { useEffect, useRef } from "react";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CLOUD_PROJECT_KIND, type WorkspaceSession } from "../types/workspace";
import { workspaceQueryKey, type WorkspaceScope } from "./useWorkspaceQuery";
import {
	isChatPreflightError,
	resumeOrchestrator,
	spawnOrchestrator,
	type OrchestratorSpawnSource,
} from "../lib/spawn-orchestrator";
import { formatOrchestratorStartupError } from "../lib/orchestrator-startup-error";
import { addRendererExceptionStep, captureRendererException } from "../lib/telemetry";
import { useUiStore } from "../stores/ui-store";
import { useCanResumeAgent } from "./useCanResumeAgent";
import { apiErrorCode } from "../lib/api-client";
import { sessionUiKey } from "../lib/session-keys";
import { sessionNavigateTarget } from "../lib/navigate-to-session";

export function useProjectOrchestratorAction({
	projectId,
	project,
	orchestrator,
	source,
	sessionId,
}: {
	projectId?: string;
	project?: WorkspaceScope["project"];
	orchestrator?: WorkspaceSession;
	source: OrchestratorSpawnSource;
	sessionId?: string;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const mutationKey = ["project-orchestrator-open", projectId];
	const routeKey = `local/${projectId ?? ""}/${sessionId ?? ""}`;
	const activeRoute = useRef<string | null>(routeKey);
	activeRoute.current = routeKey;
	useEffect(() => {
		activeRoute.current = routeKey;
		return () => { activeRoute.current = null; };
	}, [routeKey]);
	const projectKey = projectId ? sessionUiKey(projectId) : undefined;
	const isProjectRestarting = useUiStore((state) => projectKey ? state.restartingProjectIds.has(projectKey) : false);
	const isProvisioning = useUiStore((state) => projectKey ? state.provisioningProjectIds.has(projectKey) : false);
	const canResumeOrchestrator = useCanResumeAgent(orchestrator);
	const startupError = useUiStore((state) => projectKey ? state.orchestratorStartupErrors[projectKey] : undefined);
	const setStartupError = useUiStore((state) => state.setOrchestratorStartupError);
	const previousProject = useRef({ projectId });
	useEffect(() => {
		const previous = previousProject.current;
		if (previous.projectId && previous.projectId !== projectId) {
			setStartupError(previous.projectId, null);
		}
		previousProject.current = { projectId };
	}, [projectId, setStartupError]);
	useEffect(() => {
		if (projectId && orchestrator && startupError) setStartupError(projectId, null);
	}, [projectId, orchestrator, startupError, setStartupError]);
	const mutations = useMutationState({
		filters: { mutationKey, exact: true },
		select: (mutation) => ({ status: mutation.state.status, error: mutation.state.error }),
	});
	const isSpawning = mutations.some((mutation) => mutation.status === "pending");
	const resumableOrchestrator =
		orchestrator && canResumeOrchestrator && project?.kind !== CLOUD_PROJECT_KIND
			? orchestrator
			: undefined;
	const latest = mutations.at(-1);
	const error = (!orchestrator || resumableOrchestrator) && !isSpawning && latest?.status === "error" ? latest.error : null;
	const spawnError = formatOrchestratorStartupError(
		error ? (error instanceof Error ? error.message : t("shell.couldNotSpawn")) : startupError ?? "",
	);
	const mutation = useMutation({
		mutationKey,
		mutationFn: async (mode?: "tui") => {
			if (!projectId) return;
			setStartupError(projectId, null);
			// A known orchestrator opens at once; its composer shows the startup
			// shimmer while the resume runs, instead of the click waiting for it.
			const earlyResume = resumableOrchestrator ? resumeOrchestrator(resumableOrchestrator.id) : undefined;
			if (earlyResume && resumableOrchestrator && activeRoute.current === routeKey) {
				void navigate(sessionNavigateTarget(projectId, resumableOrchestrator.id));
			}
			let openedSessionId: string;
			try {
				openedSessionId = resumableOrchestrator
					? (await earlyResume, resumableOrchestrator.id)
					: await spawnOrchestrator(projectId, source, false, mode);
			} catch (cause) {
				if (apiErrorCode(cause) !== "AGENT_REQUIRED" || activeRoute.current !== routeKey) throw cause;
				useUiStore.getState().openProjectSettings(projectId, { section: "agents" });
				return;
			}
			await queryClient.invalidateQueries({ queryKey: workspaceQueryKey });
			setStartupError(projectId, null);
			// A completed request belongs to its original route, even if this
			// component survived a project or session change while it was pending.
			if (!earlyResume && activeRoute.current === routeKey) {
				void navigate(sessionNavigateTarget(projectId, openedSessionId));
			}
		},
		onError: (cause) => {
			void captureRendererException(cause, {
				source: "orchestrator-open", operation: "open_orchestrator",
				surface: sessionId ? "session_detail" : "project_board", project_id: projectId,
			});
		},
	});
	const openOrchestrator = (mode?: "tui") => {
		if (!projectId || isProjectRestarting || isProvisioning) return;
		// Read the cache synchronously as well as disabling both rendered copies.
		// Two clicks in the same render must still produce just one request.
		if (queryClient.isMutating({ mutationKey, exact: true })) return;
		void addRendererExceptionStep("Orchestrator open requested", {
			source: "orchestrator-open", operation: "open_orchestrator",
			surface: sessionId ? "session_detail" : "project_board", project_id: projectId,
		});
		if (resumableOrchestrator) {
			mutation.mutate(mode);
		} else if (orchestrator) {
			void navigate(sessionNavigateTarget(projectId, orchestrator.id));
		} else if (project) {
			mutation.mutate(mode);
		}
	};
	const openNewTask = () => {
		if (projectId && !isProjectRestarting && !isProvisioning) useUiStore.getState().requestNewTask(projectId);
	};
	return { projectId, orchestrator, isSpawning, isProjectRestarting, isProvisioning, spawnError,
		canCreateAsTui: isChatPreflightError(error), openOrchestrator, openNewTask };
}

export type ProjectOrchestratorAction = ReturnType<typeof useProjectOrchestratorAction>;
