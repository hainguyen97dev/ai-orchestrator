import type { QueryClient } from "@tanstack/react-query";
import { sessionUiKey } from "../../lib/session-keys";
import type { ApprovalMode, ChatConfigOption, ChatModel, TurnSettings } from "../../types/conversation";
import { TurnSettingsBar } from "./TurnSettingsBar";

/**
 * What a new task was started with, exactly as the new chat page's settings bar
 * drew it: the agent's own options when a session of it has reported them, else
 * AO's model list.
 */
export type LaunchSettings = {
	harness: string;
	/** Where the agent's model list is read, for the picker the session's bar uses. */
	projectId: string;
	models: ChatModel[];
	settings: TurnSettings;
	configOptions?: ChatConfigOption[];
	showApprovalMode?: boolean;
	/** What no chosen model means, as the bar names it (see TurnSettingsBar). */
	unsetModelLabel?: string;
	approvalModes?: ApprovalMode[];
};

const launchSettingsKey = (sessionId: string) => ["session-launch-settings", sessionUiKey(sessionId)] as const;

// Nothing observes these entries, so the default five minutes could drop them
// mid-way through a long setup; two hours covers a slow start without keeping a
// hand-off that nothing ever opened for the life of the app.
const keep = (queryClient: QueryClient, key: readonly string[]) => queryClient.setQueryDefaults(key, { gcTime: 2 * 60 * 60 * 1000 });

export function rememberLaunchSettings(queryClient: QueryClient, sessionId: string, settings: LaunchSettings): void {
	keep(queryClient, ["session-launch-settings"]);
	queryClient.setQueryData(launchSettingsKey(sessionId), settings);
}

export function forgetLaunchSettings(queryClient: QueryClient, sessionId: string): void {
	queryClient.removeQueries({ queryKey: launchSettingsKey(sessionId), exact: true });
}

const openingStartKey = (sessionId: string) => ["session-opening-started", sessionUiKey(sessionId)] as const;

/** When the brief that created this session was sent from the new chat page. */
export function rememberOpeningStart(queryClient: QueryClient, sessionId: string, startedAt: string): void {
	keep(queryClient, ["session-opening-started"]);
	queryClient.setQueryData(openingStartKey(sessionId), startedAt);
}

export function forgetOpeningStart(queryClient: QueryClient, sessionId: string): void {
	queryClient.removeQueries({ queryKey: openingStartKey(sessionId), exact: true });
}

export function openingStartFor(queryClient: QueryClient, sessionId: string): string | undefined {
	return queryClient.getQueryData<string>(openingStartKey(sessionId));
}

export function launchSettingsFor(queryClient: QueryClient, sessionId: string): LaunchSettings | undefined {
	return queryClient.getQueryData<LaunchSettings>(launchSettingsKey(sessionId));
}

const ignoreChange = () => undefined;
const ignorePending = () => undefined;

// The new chat page's settings bar, held still while the task starts. The
// session's own bar replaces it, in the same place, once its agent is ready.
export function LaunchSettingsBar({ harness, projectId, models, settings, configOptions, showApprovalMode, unsetModelLabel, approvalModes }: LaunchSettings) {
	const providerMode = Boolean(configOptions?.length);
	return (
		<div className="contents [&_button:disabled]:cursor-default [&_button:disabled]:opacity-100">
			<TurnSettingsBar
				models={models}
				settings={settings}
				harness={harness}
				onChange={providerMode ? undefined : ignoreChange}
				configOptions={configOptions}
				onChangeConfigOption={providerMode ? ignoreChange : undefined}
				showApprovalMode={showApprovalMode}
				unsetModelLabel={unsetModelLabel}
				approvalModes={approvalModes}
				agentSwitch={{ projectId, disabled: true, onPendingChange: ignorePending }}
				disabled
			/>
		</div>
	);
}
