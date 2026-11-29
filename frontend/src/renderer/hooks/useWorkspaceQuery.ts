import { markApiError } from "../lib/reported-errors";
import { useQuery, useQueryClient, type Query } from "@tanstack/react-query";
import type { TraySessionEntry } from "../../shared/tray";
import { useCallback, useEffect, useMemo } from "react";
import type { components } from "../../api/schema";
import { apiClient, apiErrorCode, hasTrustedApiBaseUrl } from "../lib/api-client";
import { mockWorkspaces } from "../lib/mock-data";
import { usesPreviewWorkspaceData } from "../lib/preview-mode";
import { toReviewerHarnessId } from "../lib/reviewer-harnesses";
import { captureRendererEvent } from "../lib/telemetry";
import { withQueryFields } from "../lib/query-result";
import { refetchWhenOlderThan } from "../lib/refetch-when-older-than";
import { applyOptimisticSessionKills } from "./optimistic-session-kills";
import { applyOptimisticProjectRemovals } from "./optimistic-project-removals";
import { renameReadStarted, useOptimisticRenamesVersion } from "./optimistic-renames";
import {
	applyOptimisticSessionTitles,
	withOptimisticSessionTitle,
} from "./optimistic-session-titles";
import { appI18n } from "../i18n";
import {
	type PRState,
	type PullRequestFacts,
	type SessionArtifact,
	toAgentProvider,
	toKanbanColumn,
	toProjectKind,
	toSessionActivity,
	toSessionStatus,
	newestActiveOrchestrator,
	attentionZone,
	workerSessions,
	type WorkspaceSession,
	type WorkspaceSummary,
	STANDALONE_PROJECT_KIND,
	STANDALONE_WORKSPACE_ID,
} from "../types/workspace";

function standaloneWorkspaceName(): string {
	return appI18n.t("standalone.workspaceName");
}

function placeStandaloneWorkspaceLast(workspaces: WorkspaceSummary[]): WorkspaceSummary[] {
	const standalone = workspaces.find((workspace) => workspace.id === STANDALONE_WORKSPACE_ID);
	if (!standalone) return workspaces;
	return [...workspaces.filter((workspace) => workspace.id !== STANDALONE_WORKSPACE_ID), standalone];
}

function toPullRequestFacts(pr: components["schemas"]["SessionPRFacts"]): PullRequestFacts {
	return {
		url: pr.url,
		number: pr.number,
		state: pr.state as PRState,
		ci: pr.ci,
		review: pr.review,
		mergeability: pr.mergeability,
		reviewComments: pr.reviewComments,
		updatedAt: pr.updatedAt,
		...(pr.stackParent ? { stackParent: pr.stackParent } : {}),
	};
}

export function toSessionArtifact(artifact: components["schemas"]["SessionArtifact"]): SessionArtifact {
	return {
		...(artifact.id ? { id: artifact.id } : {}),
		kind: artifact.kind,
		name: artifact.name,
		path: artifact.path,
		previewUrl: artifact.previewUrl,
		rawUrl: artifact.rawUrl,
		inlineUrl: artifact.inlineUrl,
		size: artifact.size,
		updatedAt: artifact.updatedAt,
		registered: artifact.registered,
		...(artifact.previousPaths?.length ? { previousPaths: artifact.previousPaths } : {}),
	};
}

export function toWorkspaceSession(
	session: components["schemas"]["ControllersSessionView"],
	project: Pick<WorkspaceSummary, "id" | "name">,
): WorkspaceSession {
	const statusReadiness = session.statusReadiness ?? "ready";
	const status = statusReadiness === "ready" ? toSessionStatus(session.status, session.isTerminated) : "unknown";
	const scmStatus = session.scmStatus ? toSessionStatus(session.scmStatus) : undefined;
	const kanbanColumn = toKanbanColumn(session.kanbanColumn, status);
	const activity = statusReadiness === "ready" ? toSessionActivity(session.activity) : undefined;
	if (statusReadiness === "ready" && status === "unknown") reportUnknownSessionField("status", session.status);
	if (statusReadiness === "ready" && (!activity || activity.state === "unknown")) {
		reportUnknownSessionField("activity", session.activity?.state);
	}
	return {
		id: session.id,
		terminalHandleId: session.terminalHandleId,
		terminalGeneration: session.terminalGeneration,
		workspaceId: project.id,
		workspaceName: project.name,
		title: session.terminalTitle ?? session.displayName ?? session.issueId ?? session.id,
		issueId: session.issueId,
		provider: toAgentProvider(session.harness),
		reviewerHarness: toReviewerHarnessId(session.reviewerHarness),
		reviewerConfig: session.reviewerConfig
			? {
					model: session.reviewerConfig.model ?? undefined,
					mode: session.reviewerConfig.mode ?? undefined,
					effort: session.reviewerConfig.effort ?? undefined,
					permissions: session.reviewerConfig.permissions ?? undefined,
				}
			: undefined,
		autoReviewEnabled: session.autoReviewEnabled ?? false,
		kind: session.kind === "orchestrator" ? "orchestrator" : session.kind === "worker" ? "worker" : undefined,
		mode: session.mode === "chat" ? "chat" : "tui",
		branch: session.branch || undefined,
		status,
		scmStatus,
		kanbanColumn,
		displayStatus: session.displayStatus || undefined,
		statusReadiness,
		provisionState: session.provisionState,
		...(typeof session.workspacePublished === "boolean" ? { workspacePublished: session.workspacePublished } : {}),
		provisionError: session.provisionError || undefined,
		provisionSteps: session.provisionSteps?.map((step) => ({
			id: step.id,
			status: step.status,
			startedAt: step.startedAt ?? undefined,
			endedAt: step.endedAt ?? undefined,
		})),
		branchState: session.branchState,
		branchNaming: session.branchNaming,
		staleBinary: session.staleBinary ? { version: session.staleBinary.version, since: session.staleBinary.since, switchFailedAt: session.staleBinary.switchFailedAt ?? undefined } : undefined,
		isTerminated: session.isTerminated,
		workspaceCleanup: session.workspaceCleanup,
		workspaceCleanupReportOnly: session.workspaceCleanupReportOnly,
		chatProviderPreserved: session.chatProviderPreserved,
		needsResume: session.needsResume,
		terminateOnPrMerge: session.terminateOnPrMerge ?? false,
		autoInjectReview: session.autoInjectReview ?? true,
		autoInjectCI: session.autoInjectCI ?? true,
		createdAt: session.createdAt,
		updatedAt: session.updatedAt,
		lastUserMessageAt: session.lastUserMessageAt ?? undefined,
		lastInteractionAt: session.lastInteractionAt ?? undefined,
		activity,
		previewUrl: session.previewUrl,
		previewRevision: session.previewRevision,
		isPinned: session.isPinned ?? false,
		pinnedAt: session.pinnedAt ?? undefined,
		prs: (session.prs ?? []).map(toPullRequestFacts),
		outputType: session.outputType,
		...(session.requestedOutput ? { requestedOutput: session.requestedOutput } : {}),
		artifactFiles: session.artifactFiles?.map(toSessionArtifact),
	};
}

export const workspaceQueryKey = ["workspaces"] as const;
export function workspaceStatusesChecking(workspaces: WorkspaceSummary[] | undefined): boolean {
	return (
		workspaces?.some((workspace) => workspace.sessions.some((session) => session.statusReadiness === "checking")) ??
		false
	);
}
const reportedUnknownSessionFields = new Set<string>();

function reportUnknownSessionField(field: "status" | "activity", value?: string): void {
	const reason = value ? "unrecognized" : "missing";
	const key = `${field}:${reason}`;
	if (reportedUnknownSessionFields.has(key)) return;
	reportedUnknownSessionFields.add(key);
	void captureRendererEvent("ao.renderer.session_state_unknown", {
		field,
		reason,
	});
}

function toLocalWorkspaceSession(
	session: components["schemas"]["ControllersSessionView"],
	workspaceId: string,
	workspaceName: string,
): WorkspaceSession {
	const status = toSessionStatus(session.status, session.isTerminated);
	const scmStatus = session.scmStatus ? toSessionStatus(session.scmStatus) : undefined;
	const kanbanColumn = toKanbanColumn(session.kanbanColumn, status);
	const activity = toSessionActivity(session.activity);
	if (status === "unknown") reportUnknownSessionField("status", session.status);
	if (!activity || activity.state === "unknown") reportUnknownSessionField("activity", session.activity?.state);
	return {
		id: session.id,
		terminalHandleId: session.terminalHandleId,
		terminalGeneration: session.terminalGeneration,
		workspaceId,
		workspaceName,
		title: session.terminalTitle ?? session.displayName ?? session.issueId ?? session.id,
		issueId: session.issueId,
		provider: toAgentProvider(session.harness),
		reviewerHarness: toReviewerHarnessId(session.reviewerHarness),
		reviewerConfig: session.reviewerConfig
			? {
					model: session.reviewerConfig.model ?? undefined,
					mode: session.reviewerConfig.mode ?? undefined,
					effort: session.reviewerConfig.effort ?? undefined,
					permissions: session.reviewerConfig.permissions ?? undefined,
				}
			: undefined,
		autoReviewEnabled: session.autoReviewEnabled ?? false,
		kind: session.kind === "orchestrator" ? "orchestrator" : session.kind === "worker" ? "worker" : undefined,
		// Carried through verbatim: the session surface must render from
		// the mode this session was created with, not from the current default.
		mode: session.mode === "chat" ? "chat" : "tui",
		branch: session.branch || undefined,
		status,
		scmStatus,
		kanbanColumn,
		displayStatus: session.displayStatus || undefined,
		provisionState: session.provisionState,
		...(typeof session.workspacePublished === "boolean" ? { workspacePublished: session.workspacePublished } : {}),
		provisionError: session.provisionError || undefined,
		provisionSteps: session.provisionSteps?.map((step) => ({
			id: step.id,
			status: step.status,
			startedAt: step.startedAt ?? undefined,
			endedAt: step.endedAt ?? undefined,
		})),
		branchState: session.branchState,
		branchNaming: session.branchNaming,
		staleBinary: session.staleBinary ? { version: session.staleBinary.version, since: session.staleBinary.since, switchFailedAt: session.staleBinary.switchFailedAt ?? undefined } : undefined,
		isTerminated: session.isTerminated,
		workspaceCleanup: session.workspaceCleanup,
		needsResume: session.needsResume,
		workspaceCleanupReportOnly: session.workspaceCleanupReportOnly,
		terminateOnPrMerge: session.terminateOnPrMerge ?? false,
		autoInjectReview: session.autoInjectReview ?? true,
		autoInjectCI: session.autoInjectCI ?? true,
		createdAt: session.createdAt,
		updatedAt: session.updatedAt,
		lastUserMessageAt: session.lastUserMessageAt ?? undefined,
		lastInteractionAt: session.lastInteractionAt ?? undefined,
		activity,
		previewUrl: session.previewUrl,
		previewRevision: session.previewRevision,
		isPinned: session.isPinned ?? false,
		pinnedAt: session.pinnedAt ?? undefined,
		prs: (session.prs ?? []).map(toPullRequestFacts),
		outputType: session.outputType,
		...(session.requestedOutput ? { requestedOutput: session.requestedOutput } : {}),
		artifactFiles: session.artifactFiles?.map(toSessionArtifact),
	};
}

// e2e seam (dev:web only): the Playwright fake-agent harness injects
// `window.__aoFakeAgent` (see e2e/support/fake-bridge.ts) to drive a
// deterministic, mutable session timeline off the SSE refetch path. Compiled
// out of the packaged build — the packaged renderer never sets VITE_NO_ELECTRON
// and always hits the real daemon.
type FakeAgentSeam = { snapshot: () => WorkspaceSummary[] };

class DaemonNotReadyError extends Error {
	get code(): string {
		return "DAEMON_NOT_READY_ERROR";
	}
	constructor() {
		super("Orchestrator daemon API is not ready");
		markApiError(this);
	}
}

async function fetchWorkspaces(): Promise<WorkspaceSummary[]> {
	// A rename confirmed while this read is out shows over what it returns.
	const readStartedAt = renameReadStarted();
	if (usesPreviewWorkspaceData) {
		const fake =
			typeof window !== "undefined"
				? (window as unknown as { __aoFakeAgent?: FakeAgentSeam }).__aoFakeAgent
				: undefined;
		const snapshot = applyOptimisticProjectRemovals(fake ? fake.snapshot() : mockWorkspaces);
		return applyOptimisticSessionTitles(applyOptimisticSessionKills(snapshot) ?? snapshot, readStartedAt);
	}
	if (!hasTrustedApiBaseUrl()) {
		throw new DaemonNotReadyError();
	}

	const [{ data: projectsData, error: projectsError }, { data: sessionsData, error: sessionsError }] =
		await Promise.all([apiClient.GET("/api/v1/projects"), apiClient.GET("/api/v1/sessions")]);

	if (projectsError || sessionsError) {
		throw projectsError ?? sessionsError;
	}

	const sessions = sessionsData?.sessions ?? [];
	const standaloneName = standaloneWorkspaceName();
	const projects = (projectsData?.projects ?? []).map((project) => {
		const kind = toProjectKind(project.kind);
		return {
			id: project.id,
			name: project.name,
			kind,
			path: project.path,
			folderMissing: project.folderMissing,
			autoSpawnPauses: project.autoSpawnPauses,
			orchestratorAgent: project.orchestratorAgent ? toAgentProvider(project.orchestratorAgent) : undefined,
			sessions: sessions
				.filter((session) => session.projectId === project.id)
				.map((session) => toWorkspaceSession(session, project)),
		};
	});
	const standalone: WorkspaceSummary = {
		id: STANDALONE_WORKSPACE_ID,
		name: standaloneName,
		kind: STANDALONE_PROJECT_KIND,
		path: "Not attached to a project",
		sessions: sessions
			.filter((session) => !session.projectId)
			.map((session) => toLocalWorkspaceSession(session, STANDALONE_WORKSPACE_ID, standaloneName)),
	};
	// A project the user just removed stays gone while the daemon tears it down.
	const workspaces = applyOptimisticProjectRemovals(
		standalone.sessions.length > 0 ? placeStandaloneWorkspaceLast([...projects, standalone]) : projects,
	);
	// Pending optimistic kills must survive CDC/refetch while the daemon kill is in flight.
	return applyOptimisticSessionTitles(applyOptimisticSessionKills(workspaces) ?? workspaces, readStartedAt);
}

// Shared so route loaders can prefetch via queryClient.ensureQueryData (paired
// with the router's defaultPreload: "intent") and the hook reads the same cache.
// No refetchInterval here: every observer that carries one runs its own timer,
// and timers started at different mount times do not dedupe. With ~18
// subscribers that meant several /projects + /sessions fetches per tick.
// useWorkspacePolling() is the single owner of the interval.
export const workspaceQueryOptions = {
	queryKey: workspaceQueryKey,
	queryFn: fetchWorkspaces,
	// Retrying before the daemon is up only parks the query in a 1s backoff.
	// Fetches started meanwhile (the ready-time invalidation, the shell's startup
	// fetch) join that backoff instead of running, which held the first
	// /projects + /sessions about 0.75s past "daemon listening" on cold launch.
	// Fail fast instead; the daemon status change refetches.
	retry: (failureCount: number, error: Error) => !(error instanceof DaemonNotReadyError) && failureCount < 1,
	// The poll below and event invalidations keep this fresh. A finite staleTime
	// (10 s, under the 15 s poll) made every subscriber arm a timer after each
	// fetch that fired before the next one, for data that had not changed. With
	// Infinity TanStack arms none; a mount or a return to the window still
	// refetches data older than 10 s, as the finite staleTime did on mount.
	staleTime: Number.POSITIVE_INFINITY,
	refetchOnMount: refetchWhenOlderThan(10_000),
	refetchOnWindowFocus: refetchWhenOlderThan(10_000),
};

export const workspaceRefetchInterval = (query: Query<WorkspaceSummary[]>) =>
	workspaceStatusesChecking(query.state.data) ? 300 : 15_000;

/**
 * Drives the workspace poll from one place. Mounted once by the shell; it never
 * re-renders its host (notifyOnChangeProps: []), it only keeps the timer.
 */
export function useWorkspacePolling(enabled = true) {
	useQuery({ ...workspaceQueryOptions, refetchInterval: workspaceRefetchInterval, notifyOnChangeProps: [], enabled });
}

type WorkspaceSubscriptionOptions = {
	subscribed?: boolean;
	enabled?: boolean;
};

/** Whether the project list already loaded has this project. It reads the cache
 * only and never fetches, so it is false until something else has loaded that
 * list. */
export function useCachedProjectListed(projectId?: string): boolean {
	const select = useCallback(
		(projects: { id: string }[]) => projects.some((project) => project.id === projectId),
		[projectId],
	);
	// Same options as the queries that own these lists: TanStack copies the
	// options of whichever observer rendered last onto the shared query, so a
	// bare observer here would drop their retry rules for the next refetch.
	const listed = useQuery<{ id: string }[], Error, boolean>({ ...workspaceQueryOptions, select, enabled: false });
	return Boolean(projectId) && listed.data === true;
}

export function useWorkspaceQuery(options: WorkspaceSubscriptionOptions = {}) {
	const local = useQuery({ ...workspaceQueryOptions, subscribed: options.subscribed, enabled: options.enabled });
	const localData = local.data;
	// A confirmed rename redraws every list in the commit that closes its editor;
	// the cached lists catch up a tick later (TanStack notifies on a timeout).
	const renameVersion = useOptimisticRenamesVersion();
	// renameVersion is read outside React by applyOptimisticSessionTitles.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const data = useMemo(() => applyOptimisticSessionTitles(localData), [localData, renameVersion]);
	return withQueryFields(local, { data });
}

/**
 * Subscribe a detail surface to one session instead of the complete workspace
 * tree. TanStack Query applies structural sharing to the selected value, so an
 * activity update elsewhere no longer redraws the open session workspace.
 */
export function useWorkspaceSession(sessionId: string, localLookupEnabled = true) {
	const queryClient = useQueryClient();
	const selectLocalSession = useMemo(
		() => (workspaces: WorkspaceSummary[]) =>
			workspaces.flatMap((workspace) => workspace.sessions).find((session) => session.id === sessionId),
		[sessionId],
	);
	const local = useQuery({ ...workspaceQueryOptions, select: selectLocalSession, enabled: localLookupEnabled });
	const localWorkspaces = useQuery({ ...workspaceQueryOptions, subscribed: false, enabled: localLookupEnabled && Boolean(sessionId) });
	const direct = useQuery({
		queryKey: ["session", sessionId],
		enabled: localLookupEnabled && Boolean(sessionId) && local.data === undefined,
		retry: (attempt, error) => apiErrorCode(error) === "SESSION_NOT_FOUND" && attempt < 4,
		retryDelay: 250,
		queryFn: async () => {
			const readStartedAt = renameReadStarted();
			const { data, error } = await apiClient.GET("/api/v1/sessions/{sessionId}", {
				params: { path: { sessionId } },
			});
			if (error) throw error;
			const session = data?.session;
			if (!session) return undefined;
			const project = session.projectId
				? (localWorkspaces.data?.find((workspace) => workspace.id === session.projectId) ??
					({ id: session.projectId, name: "" } satisfies Pick<WorkspaceSummary, "id" | "name">))
				: ({
						id: STANDALONE_WORKSPACE_ID,
						name: standaloneWorkspaceName(),
					} satisfies Pick<WorkspaceSummary, "id" | "name">);
			return withOptimisticSessionTitle(toWorkspaceSession(session, project), readStartedAt);
		},
	});
	const resolvedDirectSession = useMemo(() => {
		if (!direct.data) return undefined;
		const workspace = localWorkspaces.data?.find((candidate) => candidate.id === direct.data?.workspaceId);
		if (!workspace || direct.data.workspaceName === workspace.name) return direct.data;
		return { ...direct.data, workspaceName: workspace.name };
	}, [direct.data, localWorkspaces.data]);
	useEffect(() => {
		if (!localLookupEnabled) return;
		if (!resolvedDirectSession) return;
		queryClient.setQueryData<WorkspaceSummary[]>(workspaceQueryKey, (current) => {
			if (!current) return current;
			let changed = false;
			const next = current.map((workspace) => {
				if (workspace.id !== resolvedDirectSession.workspaceId) return workspace;
				if (workspace.sessions.some((session) => session.id === resolvedDirectSession.id)) return workspace;
				changed = true;
				return {
					...workspace,
					sessions: [...workspace.sessions, resolvedDirectSession],
				};
			});
			return changed ? next : current;
		});
	}, [queryClient, resolvedDirectSession, localLookupEnabled]);
	// A rename in flight shows from the commit that closes its editor.
	const renameVersion = useOptimisticRenamesVersion();
	const found = (local.data ?? resolvedDirectSession);
	// renameVersion is read outside React by withOptimisticSessionTitle.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const data = useMemo(() => withOptimisticSessionTitle(found), [found, renameVersion]);
	return withQueryFields(local, {
		data,
		isLoading: local.isLoading || direct.isLoading,
	});
}

export type WorkspaceScope = {
	project?: Pick<WorkspaceSummary, "id" | "kind" | "name" | "orchestratorAgent" | "standaloneAgent">;
	hasWorkerSessions: boolean;
	session?: WorkspaceSession;
	orchestrator?: WorkspaceSession;
};

function selectWorkspaceScope(
	workspaces: WorkspaceSummary[],
	projectId: string | undefined,
	sessionId: string | undefined,
): WorkspaceScope {
	const session = sessionId
		? workspaces.flatMap((workspace) => workspace.sessions).find((candidate) => candidate.id === sessionId)
		: undefined;
	const resolvedProjectId = session?.workspaceId ?? projectId;
	const workspace = resolvedProjectId ? workspaces.find((candidate) => candidate.id === resolvedProjectId) : undefined;
	// Do not carry the project's complete sessions array into shell chrome. With
	// React Query's structural sharing, this small metadata projection retains
	// its identity when another session in the same project streams an update.
	const project = workspace
		? {
				id: workspace.id,
				kind: workspace.kind,
				name: workspace.name,
				orchestratorAgent: workspace.orchestratorAgent,
				...(workspace.standaloneAgent ? { standaloneAgent: true } : {}),
			}
		: undefined;
	return {
		project,
		session,
		hasWorkerSessions: workspace ? workerSessions(workspace.sessions).length > 0 : false,
		orchestrator: workspace ? newestActiveOrchestrator(workspace.sessions) : undefined,
	};
}

/**
 * Subscribe shell chrome to just the routed project and session. This avoids
 * redrawing the topbar for streamed activity from every other project.
 */
export function useWorkspaceScope(projectId?: string, sessionId?: string) {
	const selectLocalScope = useMemo(
		() => (workspaces: WorkspaceSummary[]) => selectWorkspaceScope(workspaces, projectId, sessionId),
		[projectId, sessionId],
	);
	const local = useQuery({ ...workspaceQueryOptions, select: selectLocalScope, enabled: true });
	return local;
}

function selectTraySessions(workspaces: WorkspaceSummary[]): TraySessionEntry[] {
	const entries: TraySessionEntry[] = [];
	for (const workspace of workspaces) {
		for (const session of workerSessions(workspace.sessions)) {
			const zone = attentionZone(session);
			if ((zone === "merge" && session.status === "merged") || (zone !== "action" && zone !== "merge")) continue;
			entries.push({
				projectId: session.workspaceId,
				projectName: workspace.name,
				sessionId: session.id,
				title: session.title,
				zone,
			});
		}
	}
	return entries;
}

/**
 * The tray lives for the whole app lifetime, but only attention-worthy worker
 * sessions affect its native payload. Select that compact projection at the
 * query boundary so ordinary streamed activity does not wake the runtime.
 */
export function useWorkspaceTraySessions() {
	const local = useQuery({
		...workspaceQueryOptions,
		select: selectTraySessions,
	});
	return local;
}
