import { expect, it } from "vitest";
import { queryClient } from "./query-client";
import { apiErrorException } from "./api-error-exception";
import { reportRouteError } from "../components/RouteErrorCapture";

it.each([false, true])("preserves API rejection through query handling (wrapped=%s)", async (wrapped) => {
	const error = new Error("request failed");
	await expect(queryClient.fetchQuery({
		queryKey: ["api", wrapped],
		retry: false,
		queryFn: async () => { throw wrapped ? apiErrorException(error) : error; },
	})).rejects.toBeInstanceOf(Error);
});

it("keeps IPC rejection owned by main", async () => {
	const error = new Error("Error invoking remote method 'remotes:previewUrl': Error: handler failure");
	await expect(queryClient.fetchQuery({ queryKey: ["ipc"], retry: false, queryFn: () => { throw error; } })).rejects.toBe(error);
	const wrapped = apiErrorException(error);
	const mutation = queryClient.getMutationCache().build(queryClient, { retry: false, mutationFn: async () => { throw wrapped; } });
	await expect(mutation.execute(undefined)).rejects.toBe(wrapped);
	reportRouteError(wrapped);
});
