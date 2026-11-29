import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { noPRDetails } from "../lib/pr-display";
import { usePRDetailsLoad } from "./usePRDetailsLoad";
import { sessionScmSummaryQueryKey, type SessionPRSummary } from "./useSessionScmSummary";

const postMock = vi.fn(async () => ({ data: {}, error: undefined }));
vi.mock("../lib/api-client", async (importOriginal) => ({
	...(await importOriginal<typeof import("../lib/api-client")>()),
	apiClient: new Proxy({}, { get: (_target, key) => (() => ({ POST: postMock }))()[key as never] }),
}));

const URL = "https://github.com/acme/repo/pull/7";
const pr = (url = URL): SessionPRSummary => ({
	...noPRDetails(),
	url,
	number: 7,
	title: "Fix dashboard",
	state: "merged",
	provider: "github",
	repo: "acme/repo",
	author: "ada",
	sourceBranch: "fix/dashboard",
	targetBranch: "main",
	headSha: "abc123",
	additions: 1,
	deletions: 0,
	changedFiles: 1,
	ci: { autoInjectCI: false, state: "unknown", failingChecks: [], checks: [] },
	review: { decision: "none", hasUnresolvedHumanComments: false, unresolvedBy: [] },
	mergeability: { state: "mergeable", reasons: [], prUrl: url, conflictFiles: [] },
	updatedAt: "2026-11-12T00:00:00Z",
});

describe("usePRDetailsLoad", () => {
	it("reads a PR's details once, then refreshes every session that shows it", async () => {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const seed = (sessionId: string, prs: SessionPRSummary[]) => client.setQueryData(sessionScmSummaryQueryKey(sessionId), { prs, linkedPrs: [] });
		seed("sess-1", [pr()]);
		seed("sess-2", [pr()]);
		seed("sess-3", [pr("https://github.com/acme/repo/pull/8")]);
		const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

		renderHook(() => usePRDetailsLoad(pr(), "sess-1"), { wrapper });

		await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
		const invalidated = (sessionId: string) => client.getQueryState(sessionScmSummaryQueryKey(sessionId))?.isInvalidated;
		await waitFor(() => expect(invalidated("sess-1")).toBe(true));
		expect(invalidated("sess-2")).toBe(true);
		// Another PR is not this read's.
		expect(invalidated("sess-3")).toBe(false);
	});
});
