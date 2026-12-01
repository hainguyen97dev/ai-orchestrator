import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { useChatPermissionModes } from "./useChatPermissionModes";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/api-client", async (importOriginal) => ({
	...(await importOriginal<typeof import("../lib/api-client")>()),
	apiClient: new Proxy({}, { get: (_target, key) => (() => ({ GET: h.get }))()[key as never] }),
}));

it("does not reuse another agent's modes while Codex's capability request is pending", async () => {
	let answerCodex!: (value: unknown) => void;
	h.get.mockImplementation((_path: string, options: { params: { query: { agents: string } } }) => {
		if (options.params.query.agents === "codex") return new Promise((resolve) => { answerCodex = resolve; });
		return Promise.resolve({ data: { agents: [{ agent: "claude-code", modes: ["default", "accept-edits", "auto", "bypass-permissions"] }] } });
	});
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	const { result, rerender, unmount } = renderHook(({ harness }) => useChatPermissionModes(harness), {
		wrapper, initialProps: { harness: "claude-code" },
	});
	await waitFor(() => expect(result.current?.get("claude-code")).toEqual(["default", "accept-edits", "auto", "bypass-permissions"]));
	rerender({ harness: "codex" });
	expect(result.current).toBeUndefined();
	await waitFor(() => expect(h.get).toHaveBeenCalledWith("/api/v1/agents/chat/permission-modes", {
		params: { query: { agents: "codex" } },
	}));
	await act(async () => { answerCodex({ data: { agents: [{ agent: "codex", modes: ["default"] }] } }); });
	await waitFor(() => expect(result.current?.get("codex")).toEqual(["default"]));
	expect(result.current?.has("claude-code")).toBe(false);
	unmount();
	client.clear();
});
