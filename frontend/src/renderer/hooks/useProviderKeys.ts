import { apiClient } from "../lib/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "../../api/schema";
import { apiErrorException } from "../lib/api-error-exception";

export type ProviderKey = components["schemas"]["ProviderKey"];
export type ProviderKeyCheck = components["schemas"]["ProviderKeyCheck"];

export const providerKeysQueryKey = () => ["provider-keys"] as const;

async function fetchProviderKeys(): Promise<ProviderKey[]> {
	const { data, error } = await apiClient.GET("/api/v1/agents/provider-keys");
	if (error || !data) throw apiErrorException(error, "Could not load API keys.");
	return data.keys;
}

/** Saved provider keys, without their values. */
export function useProviderKeys(enabled = true) {
	return useQuery({ queryKey: providerKeysQueryKey(), queryFn: () => fetchProviderKeys(), staleTime: 30_000, enabled });
}

export function useInvalidateProviderKeys() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: providerKeysQueryKey() });
}

// Credentials go straight to the daemon and stay out of React Query's cache.

/** Removes a key AO saved, and AO's copy of it in the OS user environment. */
export async function removeProviderKey(name: string): Promise<ProviderKey> {
	const { data, error } = await apiClient.DELETE("/api/v1/agents/provider-keys/{name}", { params: { path: { name } } });
	if (error || !data) throw apiErrorException(error, "Could not remove the key.");
	return data;
}

/** Asks the provider whether it accepts secret, or the saved key when secret is empty. */
export async function checkProviderKey(name: string, secret: string): Promise<ProviderKeyCheck> {
	const { data, error } = await apiClient.POST("/api/v1/agents/provider-keys/{name}/check", {
		params: { path: { name } }, body: secret ? { secret } : {},
	});
	if (error || !data) throw apiErrorException(error, "Could not check the key.");
	return data;
}

/** The environment variable behind an `env_<NAME>` login method. */
export function providerKeyName(methodId: string): string | undefined {
	return methodId.startsWith("env_") ? methodId.slice(4) : undefined;
}
