import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	COMMAND_PALETTE_FILE_SEARCH_LIMIT,
	commandPaletteFileSearchQueryOptions,
	markSearchMatches,
} from "./command-palette-file-search";

const { localGet } = vi.hoisted(() => ({ localGet: vi.fn() }));

vi.mock("./api-client", async (importOriginal) => ({
	...(await importOriginal<typeof import("./api-client")>()),
	apiClient: new Proxy({}, { get: (_target, key) => (() => ({ GET: localGet }))()[key as never] }),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe("command palette file search", () => {
	it("uses the bounded local workspace search", async () => {
		localGet.mockResolvedValue({ data: { results: [{ path: "src/App.tsx", status: "modified", binary: false }], truncated: false } });
		const local = commandPaletteFileSearchQueryOptions({
			target: { projectId: "p", sessionId: "s" }, query: "App", errorMessage: "failed",
		});

		expect(local.queryKey).toEqual(["session-workspace-search", "s", "App", COMMAND_PALETTE_FILE_SEARCH_LIMIT]);
		expect((await local.queryFn()).results[0]?.path).toBe("src/App.tsx");
		expect(localGet).toHaveBeenCalledWith(
			"/api/v1/sessions/{sessionId}/workspace/search",
			expect.objectContaining({ params: { path: { sessionId: "s" }, query: { query: "App", limit: 20 } } }),
		);
	});


});

describe("command palette search matches", () => {
	it("marks every case-insensitive match", () => {
		expect(markSearchMatches("Needle and needle", "needle")).toBe("\u0002Needle\u0003 and \u0002needle\u0003");
		expect(markSearchMatches("nothing", "needle")).toBe("nothing");
	});





});
