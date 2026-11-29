import { apiClient } from "../lib/api-client";
import { apiErrorException } from "../lib/api-error-exception";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { components } from "../../api/schema";
import { artifactChangeError } from "../lib/artifacts";
import type { CloudCpClient } from "../lib/cloud-cp";
import { sessionArtifactFileQueryOptions } from "./useSessionWorkspaceFiles";
import { cloudSessionsQueryKey, workspaceQueryKey } from "./useWorkspaceQuery";

export type ArtifactVersionSummary = components["schemas"]["ArtifactVersionSummary"];
export type ArtifactVersion = components["schemas"]["ArtifactVersionResponse"];

const versionsKey = (sessionId: string, path: string) =>
	["session-artifact-versions", "", sessionId, path] as const;

/** A cloud session's artifacts keep their versions in the control plane, not the local daemon. */
export interface CloudArtifactVersions {
	client: CloudCpClient;
	orgId: string;
}

/** The kept versions of one artifact file, newest first; the first is current. */
export function useArtifactVersions({ cloud, enabled, path, sessionId }: { cloud?: CloudArtifactVersions; enabled: boolean; path: string; sessionId: string }) {
	return useQuery({
		enabled,
		queryKey: versionsKey(sessionId, path),
		retry: 1,
		queryFn: async (): Promise<ArtifactVersionSummary[]> => {
			if (cloud) return (await cloud.client.listSessionArtifactVersions(cloud.orgId, sessionId, path)).versions;
			const { data, error } = await apiClient.GET("/api/v1/sessions/{sessionId}/artifact-versions", {
				params: { path: { sessionId }, query: { path } },
			});
			if (error) throw apiErrorException(error, "Unable to load version history");
			return data?.versions ?? [];
		},
	});
}

/**
 * Records an edit of the file the observer has not noticed yet, then refreshes
 * the cached list with the result. The history menu runs it when it opens.
 */
export function useSyncArtifactVersions({ cloud, path, sessionId }: { cloud?: CloudArtifactVersions; path: string; sessionId: string }) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (): Promise<ArtifactVersionSummary[]> => {
			// The control plane records every committed file as it lands, so its list is current.
			if (cloud) return (await cloud.client.listSessionArtifactVersions(cloud.orgId, sessionId, path)).versions;
			const { data, error } = await apiClient.POST("/api/v1/sessions/{sessionId}/artifact-versions/sync", {
				params: { path: { sessionId } },
				body: { path },
			});
			if (error) throw apiErrorException(error, "Unable to load version history");
			return data?.versions ?? [];
		},
		onSuccess: (versions) => queryClient.setQueryData(versionsKey(sessionId, path), versions),
	});
}

/** One version's text content. A saved version never changes, so it is cached for good. */
export function useArtifactVersion({ cloud, path, sessionId, version }: { cloud?: CloudArtifactVersions; path: string; sessionId: string; version: number | null }) {
	return useQuery({
		enabled: version !== null,
		queryKey: [...versionsKey(sessionId, path), version] as const,
		queryFn: async (): Promise<ArtifactVersion> => {
			if (cloud) return cloud.client.getSessionArtifactVersion(cloud.orgId, sessionId, path, version!);
			const { data, error } = await apiClient.GET("/api/v1/sessions/{sessionId}/artifact-versions/{version}", {
				params: { path: { sessionId, version: version! }, query: { path } },
			});
			if (error) throw apiErrorException(error, "Unable to load this version");
			if (!data) throw new Error("Unable to load this version");
			return data;
		},
		staleTime: Infinity,
	});
}

/** Rewrites the file with an earlier version; the restore becomes the newest version. */
export function useRestoreArtifactVersion({ cloud, path, rawUrl, sessionId }: { cloud?: CloudArtifactVersions; path: string; rawUrl?: string; sessionId: string }) {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({ version }: { version: number }) => {
			if (cloud) {
				return cloud.client.restoreSessionArtifactVersion(cloud.orgId, sessionId, path, version)
					.catch((error: unknown) => { throw artifactChangeError(error, t("artifacts.viewOnly")); });
			}
			const { data, error } = await apiClient.POST("/api/v1/sessions/{sessionId}/artifact-versions/restore", {
				params: { path: { sessionId } },
				body: { path, version },
			});
			if (error) throw apiErrorException(error, "Unable to restore this version");
			if (!data) throw new Error("Unable to restore this version");
			return data;
		},
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: sessionArtifactFileQueryOptions(sessionId, path, rawUrl).queryKey }),
				queryClient.invalidateQueries({ queryKey: versionsKey(sessionId, path) }),
				// The session's artifact list carries each file's modified time
				// (and, for a cloud file, the link that changes with it).
				queryClient.invalidateQueries({ queryKey: cloud ? cloudSessionsQueryKey : workspaceQueryKey }),
			]);
		},
	});
}
