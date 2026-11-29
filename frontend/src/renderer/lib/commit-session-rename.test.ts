import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renameReadStarted, resetOptimisticRenamesForTest } from "../hooks/optimistic-renames";
import { applyOptimisticSessionTitles } from "../hooks/optimistic-session-titles";
import { workspaceQueryKey } from "../hooks/useWorkspaceQuery";
import { useUiStore } from "../stores/ui-store";
import type { WorkspaceSummary } from "../types/workspace";

const h = vi.hoisted(() => ({ renameSession: vi.fn() }));
vi.mock("./rename-session", () => ({ renameSession: h.renameSession }));

import { commitSessionRename } from "./commit-session-rename";

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };
function deferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

beforeEach(() => {
	resetOptimisticRenamesForTest();
	useUiStore.getState().clearGlobalToast();
	h.renameSession.mockReset();
});

describe("renaming a local session", () => {
	const target = { id: "s-1", title: "Old" };
	const workspaces = (title: string): WorkspaceSummary[] => [
		{ id: "p-1", name: "repo", path: "/repo", sessions: [{ ...target, workspaceId: "p-1", workspaceName: "repo", title }] } as unknown as WorkspaceSummary,
	];
	const localClient = () => {
		const queryClient = new QueryClient();
		queryClient.setQueryData(workspaceQueryKey, workspaces("Old"));
		return queryClient;
	};
	const shownIn = (queryClient: QueryClient) => ({
		list: queryClient.getQueryData<WorkspaceSummary[]>(workspaceQueryKey)?.[0]?.sessions[0]?.title,
	});

	it("writes the new name to the lists before the request returns", () => {
		h.renameSession.mockReturnValue(new Promise(() => {}));
		const queryClient = localClient();

		void commitSessionRename(queryClient, target, "  New  ");

		expect(h.renameSession).toHaveBeenCalledWith("s-1", "New");
		expect(shownIn(queryClient).list).toBe("New");
	});

	it("sends a newer name only after the older request answers, and keeps it", async () => {
		const older = deferred<void>();
		const newer = deferred<void>();
		h.renameSession.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
		const queryClient = localClient();
		vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();

		const first = commitSessionRename(queryClient, target, "First");
		const second = commitSessionRename(queryClient, { ...target, title: "First" }, "Second");
		// The daemon stores renames in arrival order, so the newer one waits.
		expect(h.renameSession).toHaveBeenCalledTimes(1);
		older.resolve();
		await first;
		await vi.waitFor(() => expect(h.renameSession).toHaveBeenCalledTimes(2));
		expect(h.renameSession).toHaveBeenLastCalledWith("s-1", "Second");
		// The older answer does not bring its name back.
		expect(shownIn(queryClient).list).toBe("Second");
		newer.resolve();
		await second;

		expect(shownIn(queryClient).list).toBe("Second");
	});

	it("still sends a newer name after an older request fails", async () => {
		h.renameSession.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(undefined);
		const queryClient = localClient();
		vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();

		const first = commitSessionRename(queryClient, target, "First");
		const second = commitSessionRename(queryClient, { ...target, title: "First" }, "Second");

		await expect(first).resolves.toBe(false);
		await expect(second).resolves.toBe(true);
		expect(shownIn(queryClient).list).toBe("Second");
		// The failure was superseded before it landed, so nothing is said.
		expect(useUiStore.getState().globalToasts).toHaveLength(0);
	});

	it("rolls a failure back to the title it showed", async () => {
		h.renameSession.mockRejectedValue(new Error("boom"));
		const queryClient = new QueryClient();
		// The tab shows the program's title ("vim"); the given name is still "Old".
		queryClient.setQueryData(workspaceQueryKey, workspaces("vim"));
		vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();

		await expect(commitSessionRename(queryClient, { ...target, title: "vim" }, "New")).resolves.toBe(false);

		expect(shownIn(queryClient).list).toBe("vim");
	});

	it("shows its rename over a read that began before the answer", async () => {
		const answer = deferred<void>();
		h.renameSession.mockReturnValue(answer.promise);
		const queryClient = localClient();
		vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
		const pending = commitSessionRename(queryClient, target, "New");
		const staleRead = renameReadStarted();
		answer.resolve();
		await pending;
		const freshRead = renameReadStarted();

		expect(applyOptimisticSessionTitles(workspaces("Old"), staleRead)[0]?.sessions[0]?.title).toBe("New");
		// A read begun after the answer is left alone.
		const fresh = workspaces("New");
		expect(applyOptimisticSessionTitles(fresh, freshRead)).toBe(fresh);
	});
});

describe("renaming without a query cache", () => {
	it("still runs the caller's refresh once the rename is stored", async () => {
		h.renameSession.mockResolvedValue(undefined);
		const refresh = vi.fn();

		await expect(commitSessionRename(null, { id: "s-1", title: "Old" }, "New", { refresh })).resolves.toBe(true);

		expect(h.renameSession).toHaveBeenCalledWith("s-1", "New");
		expect(refresh).toHaveBeenCalledTimes(1);
	});
});
