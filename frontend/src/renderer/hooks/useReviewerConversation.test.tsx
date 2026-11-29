import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { reviewerConversationQueryKey, useReviewerConversationCommands } from "./useReviewerConversation";

const mocks = vi.hoisted(() => ({ patch: vi.fn(), post: vi.fn(), client: vi.fn() }));
vi.mock("../lib/api-client", async (importOriginal) => ({
	...(await importOriginal<typeof import("../lib/api-client")>()),
	apiClient: new Proxy({}, { get: (_target, key) => (mocks.client)()[key as never] }),
}));

it("surfaces a failed reviewer restore and permits retry", async () => {
	mocks.post.mockReset().mockResolvedValueOnce({ error: { error: { message: "Reviewer restore failed" } } }).mockResolvedValueOnce({ data: {} });
	mocks.client.mockReturnValue({ POST: mocks.post });
	const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	const { result } = renderHook(() => useReviewerConversationCommands("review-1"), { wrapper });
	act(() => result.current.resumeAgent("worker-1"));
	await waitFor(() => expect(result.current.resumeError).toBeDefined());
	expect(result.current.resumingAgent).toBe(false);
	act(() => result.current.resumeAgent("worker-1"));
	await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
	await waitFor(() => expect(result.current.resumeError).toBeUndefined());
	client.clear();
});

it("sends a settings choice and refreshes the review's conversation", async () => {
	mocks.patch.mockReset().mockResolvedValue({ data: {} });
	mocks.client.mockReturnValue({ PATCH: mocks.patch });
	const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	const { result } = renderHook(() => useReviewerConversationCommands("same-review"), { wrapper });
	act(() => result.current.chooseSettings({ model: "review-model", reasoningEffort: "high", approvalMode: "auto" }));
	await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/api/v1/reviews/{reviewId}/conversation/settings", {
		params: { path: { reviewId: "same-review" } },
		body: { model: "review-model", reasoningEffort: "high", approvalMode: "auto" },
	}));
	await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: reviewerConversationQueryKey("same-review") }));
	client.clear();
});

it("restores the reviewer without resuming the worker", async () => {
	mocks.post.mockReset().mockResolvedValue({ data: {} });
	mocks.client.mockReturnValue({ POST: mocks.post });
	const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	const { result } = renderHook(() => useReviewerConversationCommands("same-review"), { wrapper });
	act(() => result.current.resumeAgent("worker-1"));
	await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/api/v1/sessions/{sessionId}/reviews/restore", { params: { path: { sessionId: "worker-1" } } }));
	await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-reviews", "worker-1"] }));
	expect(invalidate).toHaveBeenCalledWith({ queryKey: reviewerConversationQueryKey("same-review") });
	client.clear();
});
