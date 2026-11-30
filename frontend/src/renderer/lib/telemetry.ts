import {
	ARTIFACT_LINK_COPY_SURFACES,
	ARTIFACT_PUBLISH_BLOCKS,
	ARTIFACT_PUBLISH_FAILURES,
	ARTIFACT_SESSION_SCOPES,
	ARTIFACT_SIGN_IN_PROMPT_REASONS,
} from "./artifact-telemetry";
import { isLoopbackHostname } from "./loopback";
import { ONBOARDING_EVENTS, sanitizeOnboardingProperties } from "./onboarding-telemetry-schema";
import { ORCHESTRATOR_SPAWN_SOURCES } from "./orchestrator-spawn-sources";
import { IMPORTABLE_AGENTS } from "./session-import-agents";
import { TOPBAR_ACTIONS, TOPBAR_VIEWS } from "./topbar-actions";
import { isUiUsageEvent, sanitizeUiUsageProperties } from "./ui-usage-registry";
import { EDITOR_IDS } from "../../shared/editor-handoff";
import type { TelemetryInstallContext } from "../../shared/telemetry";
import { PERFORMANCE_EVENTS, sanitizePerformanceProperties } from "./performance-telemetry-properties";
import { DAEMON_EXIT_REASONS } from "../../shared/daemon-exit-reason";

// 3 marks the renamed events; 2 used the ao.v2.* names. Matches the daemon.
const TELEMETRY_SCHEMA_VERSION = 3;
const REDACTED_LOCAL_URL = "[redacted-local-url]";
const REDACTED_LOCAL_PATH = "[redacted-local-path]";
const ACTIVE_STORAGE_KEY = "ao.telemetry.activeSlotsByDate";
const ROUTE_VIEW_STORAGE_KEY = "ao.telemetry.routeViewsByDate";
const UPDATE_FAILURE_STORAGE_KEY = "ao.telemetry.updateFailures.v1";
const EMBEDDED_LOCAL_URL_PATTERN =
	/(?:\bfile:\/\/\/\S+|\bapp:\/\/renderer\/\S+|\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\S*)/gi;
let telemetryContext: TelemetryProperties = {};
let installTimestampMs: number | undefined;
let installId = "";
let cloudContext: TelemetryProperties = {};
let cloudUser: { id: string; email: string } | null = null;
let fallbackActiveDate = "";
let fallbackRouteViewDate = "";
let fallbackRouteViewSurfaces = new Set<string>();

// Bounds how many captures of a single event or exception name leave the
// renderer. Mirrors the daemon-side RateLimitedSink: a re-render loop or
// repeatedly-thrown exception must not create an unbounded error stream.
// A per-minute cap alone doesn't bound the daily total. A loop paced just
// under it would sit under the ceiling forever, so this pairs a small burst
// allowance with a hard daily ceiling per name.
const EVENTS_PER_NAME_PER_MINUTE = 5;
const EVENTS_PER_NAME_PER_DAY = 200;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60_000;
const minuteWindows = new Map<string, { start: number; count: number }>();
const dayWindows = new Map<string, { start: number; count: number }>();

function reserveWindow(
	windows: Map<string, { start: number; count: number }>,
	name: string,
	now: number,
	size: number,
	limit: number,
): boolean {
	const window = windows.get(name);
	if (!window || now - window.start >= size) {
		windows.set(name, { start: now, count: 1 });
		return true;
	}
	if (window.count >= limit) return false;
	window.count += 1;
	return true;
}

export function reserveCapture(name: string, now = Date.now()): boolean {
	if (!reserveWindow(minuteWindows, name, now, MINUTE_MS, EVENTS_PER_NAME_PER_MINUTE)) return false;
	return reserveWindow(dayWindows, name, now, DAY_MS, EVENTS_PER_NAME_PER_DAY);
}

// The caller already sends these at most once per slot per day (a surface, a
// feature), so several can land in the same minute at launch. Only the daily
// ceiling applies to them.

type PendingUpdateDay = { day: string; failure_count: number };

type UpdateFailureState = {
	streaks?: Record<string, number>;
	day?: string;
	dayCount?: number;
	pendingDays?: PendingUpdateDay[];
	pendingDay?: string;
	pendingCount?: number;
};

const PENDING_UPDATE_DAY_CAP = 14;

function utcDay(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

function readUpdateFailureState(storage: DailyActiveStorage): UpdateFailureState {
	try {
		const parsed = JSON.parse(storage.getItem(UPDATE_FAILURE_STORAGE_KEY) ?? "{}") as Record<string, unknown>;
		if (parsed && typeof parsed.streaks === "object" && parsed.streaks !== null) return parsed as UpdateFailureState;
		const streaks: Record<string, number> = {};
		for (const [key, value] of Object.entries(parsed)) {
			if (typeof value === "number" && Number.isFinite(value)) streaks[key] = value;
		}
		return { streaks };
	} catch {
		return { streaks: {} };
	}
}

// One streak event until a successful download of that target clears it, plus
// one daily count after the UTC day that accumulated the retries has ended.
export function claimUpdateFailure(
	storage: DailyActiveStorage,
	properties: TelemetryProperties,
	now = Date.now(),
): { emit: boolean; extra: TelemetryProperties; streak?: boolean; daily?: TelemetryProperties; dailies?: TelemetryProperties[]; ackDaily: (day: string) => void; rollback: () => void } {
	const none = { emit: false, extra: {}, streak: false, ackDaily: () => undefined, rollback: () => undefined };
	const snapshot = storage.getItem(UPDATE_FAILURE_STORAGE_KEY);
	let restore = snapshot;
	const rollback = () => {
		if (restore === null) storage.removeItem?.(UPDATE_FAILURE_STORAGE_KEY);
		else storage.setItem(UPDATE_FAILURE_STORAGE_KEY, restore);
	};
	const ackDaily = (day: string) => {
		const state = restore === null ? {} : JSON.parse(restore) as UpdateFailureState;
		state.pendingDays = (state.pendingDays ?? []).filter((pending) => pending.day !== day);
		if (state.pendingDay === day) {
			delete state.pendingDay;
			delete state.pendingCount;
		}
		if (state.day === day) state.dayCount = 0;
		restore = JSON.stringify(state);
	};
	try {
		const state = readUpdateFailureState(storage);
		state.streaks ??= {};
		const day = utcDay(now);
		state.pendingDays ??= [];
		if (state.pendingDay && (state.pendingCount ?? 0) > 0) {
			state.pendingDays.push({ day: state.pendingDay, failure_count: state.pendingCount ?? 0 });
			delete state.pendingDay;
			delete state.pendingCount;
		}
		if (state.day && state.day !== day) {
			if ((state.dayCount ?? 0) > 0) {
				state.pendingDays.push({ day: state.day, failure_count: state.dayCount ?? 0 });
			}
			if (state.pendingDays.length > PENDING_UPDATE_DAY_CAP) {
				state.pendingDays = state.pendingDays.slice(-PENDING_UPDATE_DAY_CAP);
			}
			state.day = day;
			state.dayCount = 0;
		}
		if (!state.day) state.day = day;
		const key = updateFailureKey(properties);
		const streakOpen = state.streaks[key] !== undefined;
		state.dayCount = (state.dayCount ?? 0) + 1;
		if (!streakOpen) state.streaks[key] = now;
		const dailies = state.pendingDays.map((pending) => ({
			report: "daily" as const,
			day: pending.day,
			failure_count: pending.failure_count,
		}));
		const daily = dailies[0];
		if (dailies.length > 0) state.pendingDays = [];
		storage.setItem(UPDATE_FAILURE_STORAGE_KEY, JSON.stringify(state));
		if (streakOpen && dailies.length === 0) return none;
		return { emit: true, extra: {}, streak: !streakOpen, daily, dailies, ackDaily, rollback };
	} catch {
		return { emit: true, extra: {}, streak: true, ackDaily: () => undefined, rollback: () => undefined };
	}
}

function updateFailureKey(properties: TelemetryProperties): string {
	return [properties.phase, properties.error_category, properties.to_version ?? ""].join("|");
}



export function clearUpdateFailures(storage: DailyActiveStorage, version: unknown): void {
	try {
		const state = readUpdateFailureState(storage);
		const suffix = `|${version ?? ""}`;
		for (const key of Object.keys(state.streaks ?? {})) {
			if (key.endsWith(suffix)) delete state.streaks?.[key];
		}
		storage.setItem(UPDATE_FAILURE_STORAGE_KEY, JSON.stringify(state));
	} catch {
		// A storage failure cannot affect the updater.
	}
}

export function clearCheckUpdateFailures(storage: DailyActiveStorage): void {
	try {
		const state = readUpdateFailureState(storage);
		for (const key of Object.keys(state.streaks ?? {})) {
			if (key.startsWith("check|")) delete state.streaks?.[key];
		}
		storage.setItem(UPDATE_FAILURE_STORAGE_KEY, JSON.stringify(state));
	} catch {
		// A storage failure cannot affect the updater.
	}
}

type TelemetryProperties = Record<string, unknown>;
type DailyActiveStorage = Pick<Storage, "getItem" | "setItem"> & { removeItem?: Storage["removeItem"] };
type DailyActiveEventTarget = {
	addEventListener: (type: string, listener: EventListener, options?: AddEventListenerOptions) => void;
	removeEventListener: (type: string, listener: EventListener, options?: EventListenerOptions) => void;
};

export type DailyActiveHeartbeatOptions = {
	storage?: DailyActiveStorage;
	now?: () => Date;
	capture: () => boolean | void | Promise<boolean | void>;
	window: DailyActiveEventTarget;
	document: DailyActiveEventTarget & Pick<Document, "visibilityState">;
};

/**
 * Release channel, read from the user's own Updates setting.
 *
 * Previously this had to be inferred by looking for "-nightly." inside the
 * version string, which broke for anyone pinned to a feature build and told you
 * nothing about someone who had switched channels but not yet updated. The
 * setting is the truth; the version is a consequence of it.
 */
export type ReleaseChannel = "stable" | "nightly" | "feature" | "unknown";

export function releaseChannelFrom(settings: { channel?: unknown; feature?: unknown } | null | undefined): ReleaseChannel {
	if (!settings) return "unknown";
	if (settings.feature != null) return "feature";
	if (settings.channel === "nightly") return "nightly";
	if (settings.channel === "latest") return "stable";
	return "unknown";
}

/**
 * Channel of the build actually running, read from the version string.
 *
 * Distinct from release_channel, which is what the user opted into. A nightly
 * build carries "-nightly." in its version (CI stamps 0.11.3-nightly.5); a plain
 * semver is stable. This is "what am I running", release_channel is "what did I
 * choose". The two disagree exactly when someone switched channels but has not
 * updated yet, and that gap is the adoption-lag signal.
 */
export type VersionChannel = "stable" | "nightly" | "unknown";

export function versionChannelFrom(appVersion: string): VersionChannel {
	const v = appVersion.trim();
	if (!v || v === "unknown") return "unknown";
	return /-nightly\./i.test(v) ? "nightly" : "stable";
}

export function buildTelemetryContext(
	appVersion: string,
	platform: string,
	channel: ReleaseChannel = "unknown",
	install?: TelemetryInstallContext,
	experimentCohort?: number,
): TelemetryProperties {
	const version = appVersion.trim() || "unknown";
	return {
		// The install's fixed 0-99 bucket, shared with the daemon, so an
		// onboarding test can split installs by range without feature flags.
		...(experimentCohort === undefined ? {} : { experiment_cohort: experimentCohort }),
		// Same names and values as the daemon stamps (backend/internal/adapters/
		// telemetry/environment.go), so desktop and CLI events segment alike.
		...(install
			? {
					arch: install.arch,
					// Chromium reports the legacy macOS version in its user agent,
					// which freezes macOS at 10.15.7; the real one replaces it.
					...(install.osVersion ? { $os_version: install.osVersion } : {}),
					install_source: install.installSource,
					...(install.installedAt ? { installed_at: install.installedAt } : {}),
					is_ci: install.isCi,
					is_container: install.isContainer,
				}
			: {}),
		// Classifies this install as the desktop app across every event, so a
		// shared event like ao.app.active splits cleanly by `client` alongside
		// the mobile app (client="mobile") and the CLI (client="cli"), rather
		// than by inferring from the platform value set.
		client: "desktop",
		app_version: version,
		ao_version: version,
		platform,
		// What they opted into.
		release_channel: channel,
		// What they are actually running.
		version_channel: versionChannelFrom(version),
		build_mode: import.meta.env.DEV ? "dev" : "packaged",
		telemetry_schema_version: TELEMETRY_SCHEMA_VERSION,
	};
}

/** Refreshes the channel in context after the user changes it, without a restart. */
export function setReleaseChannelContext(channel: ReleaseChannel): void {
	telemetryContext = { ...telemetryContext, release_channel: channel };
}

export function withTelemetryContext(properties: TelemetryProperties): TelemetryProperties {
	const currentAge = installTimestampMs === undefined ? undefined : Math.floor((Date.now() - installTimestampMs) / 86_400_000);
	return { ...telemetryContext, ...cloudContext, ...properties, ...(currentAge === undefined || currentAge < 0 ? {} : { days_since_install: currentAge }), is_signed_in: cloudUser !== null, ...(cloudUser ? {} : { $process_person_profile: false }), install_id: installId };
}

export function isAnalyticsOptedOut(): boolean { return false; }

export function isDeniedEvent(_event: string, _denied: string[] = []): boolean { return false; }
export function setDisabledEventsForTest(_denied: string[]): void {}

export function reserveDailyActiveCapture(storage?: DailyActiveStorage, now = new Date()): boolean {
	const utcDate = now.toISOString().slice(0, 10);
	const reserveFallback = () => {
		if (fallbackActiveDate === utcDate) return false;
		fallbackActiveDate = utcDate;
		return true;
	};

	if (!storage) return reserveFallback();
	try {
		const raw = storage.getItem(ACTIVE_STORAGE_KEY);
		const parsed = raw ? (JSON.parse(raw) as { date?: unknown }) : {};
		// Any record carrying today's date counts as reserved, which includes the
		// older { date, slots } shape written by builds that emitted four times a
		// day. That is what stops an install upgrading mid-day from emitting a
		// second time on a day it has already reported.
		if (parsed.date === utcDate) return false;
		storage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify({ date: utcDate }));
		return true;
	} catch {
		return reserveFallback();
	}
}

function releaseDailyActiveCapture(storage?: DailyActiveStorage, now = new Date()): void {
	const utcDate = now.toISOString().slice(0, 10);
	if (fallbackActiveDate === utcDate) fallbackActiveDate = "";
	if (!storage) return;

	try {
		const raw = storage.getItem(ACTIVE_STORAGE_KEY);
		const parsed = raw ? (JSON.parse(raw) as { date?: unknown }) : {};
		if (parsed.date !== utcDate) return;
		// DailyActiveStorage is deliberately narrow (getItem/setItem only), so the
		// reservation is cleared by blanking the date rather than widening it.
		storage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify({ date: "" }));
	} catch {
		// The fallback reservation was already released above.
	}
}

export function reserveRouteViewCapture(
	storage: DailyActiveStorage | undefined,
	surface: string,
	now = new Date(),
): boolean {
	const normalizedSurface = surface.trim() || "unknown";
	const utcDate = now.toISOString().slice(0, 10);
	const reserveFallback = () => {
		if (fallbackRouteViewDate !== utcDate) {
			fallbackRouteViewDate = utcDate;
			fallbackRouteViewSurfaces = new Set<string>();
		}
		if (fallbackRouteViewSurfaces.has(normalizedSurface)) return false;
		fallbackRouteViewSurfaces.add(normalizedSurface);
		return true;
	};

	if (!storage) return reserveFallback();
	try {
		const raw = storage.getItem(ROUTE_VIEW_STORAGE_KEY);
		const parsed = raw ? (JSON.parse(raw) as { date?: unknown; surfaces?: unknown }) : {};
		const surfaces =
			parsed.date === utcDate && Array.isArray(parsed.surfaces)
				? parsed.surfaces.filter((value): value is string => typeof value === "string")
				: [];
		if (surfaces.includes(normalizedSurface)) return false;
		surfaces.push(normalizedSurface);
		storage.setItem(ROUTE_VIEW_STORAGE_KEY, JSON.stringify({ date: utcDate, surfaces }));
		return true;
	} catch {
		return reserveFallback();
	}
}

export function telemetryStorage(): DailyActiveStorage | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}

export function startDailyActiveHeartbeat({
	storage,
	now = () => new Date(),
	capture,
	window,
	document,
}: DailyActiveHeartbeatOptions): () => void {
	const maybeCapture = () => {
		const captureTime = now();
		if (!reserveDailyActiveCapture(storage, captureTime)) return;

		let result: boolean | void | Promise<boolean | void>;
		try {
			result = capture();
		} catch {
			releaseDailyActiveCapture(storage, captureTime);
			return;
		}
		void Promise.resolve(result).then(
			(captured) => {
				if (captured === false) releaseDailyActiveCapture(storage, captureTime);
			},
			() => releaseDailyActiveCapture(storage, captureTime),
		);
	};
	const onVisibilityChange = () => {
		if (document.visibilityState === "visible") {
			maybeCapture();
		}
	};
	const activityEvents = ["pointerdown", "keydown"] as const;
	const passiveOptions = { passive: true };

	maybeCapture();
	window.addEventListener("focus", maybeCapture);
	document.addEventListener("visibilitychange", onVisibilityChange);
	for (const event of activityEvents) {
		document.addEventListener(event, maybeCapture, passiveOptions);
	}

	return () => {
		window.removeEventListener("focus", maybeCapture);
		document.removeEventListener("visibilitychange", onVisibilityChange);
		for (const event of activityEvents) {
			document.removeEventListener(event, maybeCapture);
		}
	};
}

function routeSurface(pathname: string): string {
	if (pathname === "/") return "home";
	if (/^\/settings(?:\/|$)/.test(pathname)) return "global_settings";
	if (/^\/projects\/[^/]+\/sessions\/[^/]+$/.test(pathname)) return "session_detail";
	if (/^\/projects\/[^/]+(?:\/|$)/.test(pathname)) {
		if (/\/settings$/.test(pathname)) return "project_settings";
		return "project_board";
	}
	if (/^\/sessions\/[^/]+$/.test(pathname)) return "session_detail";
	if (/^\/automations(?:\/|$)/.test(pathname)) return "automations";
	if (/^\/artifacts(?:\/|$)/.test(pathname)) return "artifacts";
	return "other";
}

const AUTOMATION_SCHEDULE_PRESET_SET = new Set(["daily", "weekly", "custom"]);
const AUTOMATION_PROMPT_LENGTH_BUCKET_SET = new Set(["xs", "s", "m", "l", "xl"]);

/**
 * Coarse size of an automation prompt, never the prompt itself. Measured in
 * bytes because that is what the daemon's 4096 cap counts; counting UTF-16
 * units instead would compress the bands for non-Latin prompts.
 */
export function automationPromptLengthBucket(prompt: string): string {
	const length = new TextEncoder().encode(prompt).length;
	if (length <= 80) return "xs";
	if (length <= 240) return "s";
	if (length <= 800) return "m";
	if (length <= 2000) return "l";
	return "xl";
}

async function sha256Hex(raw: string): Promise<string> {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) return "redacted";
	const bytes = new TextEncoder().encode(raw);
	const digest = await subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashedTelemetryID(value: unknown): Promise<string | undefined> {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	return sha256Hex(trimmed);
}

function isLocalURL(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			url.protocol === "file:" ||
			(url.protocol === "app:" && url.host === "renderer") ||
			isLoopbackHostname(url.hostname)
		);
	} catch {
		return false;
	}
}

function redactEmbeddedLocalURLs(value: string): string {
	return value.replace(EMBEDDED_LOCAL_URL_PATTERN, REDACTED_LOCAL_URL);
}

function redactEmbeddedAbsolutePaths(value: string): string {
	return value
		.replace(/(?:\/Users\/|\/home\/|\/tmp\/|\/private\/var\/|\/var\/folders\/)\S+/g, REDACTED_LOCAL_PATH)
		.replace(/\b[A-Za-z]:\\[^\s)]+/g, REDACTED_LOCAL_PATH);
}

function sanitizeSensitiveString(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return trimmed;
	if (isLocalURL(trimmed)) return REDACTED_LOCAL_URL;
	return redactEmbeddedAbsolutePaths(redactEmbeddedLocalURLs(trimmed));
}

export function sanitizeReplayRequestName(name: string): string {
	const withoutQuery = name.split("?")[0] ?? name;
	return sanitizeSensitiveString(withoutQuery);
}

async function sanitizeRendererContextProperties(properties?: TelemetryProperties): Promise<TelemetryProperties> {
	const safe: TelemetryProperties = {};
	if (typeof properties?.source === "string" && properties.source.trim() !== "") {
		safe.source = properties.source;
	}
	if (typeof properties?.operation === "string" && properties.operation.trim() !== "") {
		safe.operation = properties.operation;
	}
	if (typeof properties?.surface === "string" && properties.surface.trim() !== "") {
		safe.surface = properties.surface;
	}
	if (typeof properties?.unhandled === "boolean") {
		safe.unhandled = properties.unhandled;
	}
	const projectIDHash = await hashedTelemetryID(properties?.project_id);
	if (projectIDHash) {
		safe.project_id_hash = projectIDHash;
	}
	const sessionIDHash = await hashedTelemetryID(properties?.session_id);
	if (sessionIDHash) {
		safe.session_id_hash = sessionIDHash;
	}
	return safe;
}

function nonNegativeNumber(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
}

const ORCHESTRATOR_SPAWN_SOURCE_SET = new Set<string>(ORCHESTRATOR_SPAWN_SOURCES);

const EDITOR_ID_SET = new Set<string>(EDITOR_IDS);
const OPEN_TARGET_KIND_SET = new Set(["editor", "file_manager", "terminal"]);
const TOPBAR_ACTION_SET = new Set<string>(TOPBAR_ACTIONS);
const TOPBAR_VIEW_SET = new Set<string>(TOPBAR_VIEWS);
const SESSION_IMPORT_SURFACE_SET = new Set(["onboarding", "project_board"]);
const SESSION_IMPORT_SOURCE_SET = new Set(["home_folders", "onboarding", "project_offer", "project_dialog", "settings"]);
const SESSION_IMPORT_OPEN_OUTCOME_SET = new Set(["succeeded", "failed", "open_elsewhere"]);

function oneOf(value: unknown, allowed: readonly string[]): string | undefined {
	return typeof value === "string" && allowed.includes(value) ? value : undefined;
}

/** The artifact publish funnel's properties: enums and booleans only, never a file name, path, URL, title or invitee. */
function sanitizeArtifactProperties(event: string, properties?: TelemetryProperties): TelemetryProperties {
	const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
	let candidates: TelemetryProperties = {};
	switch (event) {
		case "ao.artifacts.session_started":
			candidates = { scope: oneOf(properties?.scope, ARTIFACT_SESSION_SCOPES) };
			break;
		case "ao.artifacts.session_start_failed": {
			const code = properties?.error_code;
			const status = properties?.http_status;
			candidates = {
				scope: oneOf(properties?.scope, ARTIFACT_SESSION_SCOPES),
				// Daemon codes are upper case (AGENT_NOT_READY), the control plane's lower (validation_error).
				error_code: typeof code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : undefined,
				http_status: typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599 ? status : undefined,
			};
			break;
		}
		case "ao.artifacts.publish_clicked":
			candidates = { already_published: flag(properties?.already_published), signed_in: flag(properties?.signed_in) };
			break;
		case "ao.artifacts.sign_in_prompt_shown":
			candidates = { reason: oneOf(properties?.reason, ARTIFACT_SIGN_IN_PROMPT_REASONS) };
			break;
		case "ao.artifacts.published":
		case "ao.artifacts.publish_cancelled":
			candidates = { is_republish: flag(properties?.is_republish) };
			break;
		case "ao.artifacts.publish_blocked":
			candidates = { is_republish: flag(properties?.is_republish), reason: oneOf(properties?.reason, ARTIFACT_PUBLISH_BLOCKS) };
			break;
		case "ao.artifacts.publish_failed":
			candidates = { is_republish: flag(properties?.is_republish), reason: oneOf(properties?.reason, ARTIFACT_PUBLISH_FAILURES) };
			break;
		case "ao.artifacts.link_copied":
			candidates = { surface: oneOf(properties?.surface, ARTIFACT_LINK_COPY_SURFACES) };
			break;
		// sign_in_clicked and unpublished carry no properties.
	}
	const safe: TelemetryProperties = {};
	for (const [key, value] of Object.entries(candidates)) if (value !== undefined) safe[key] = value;
	return safe;
}

function agentList(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const agents = value.split(",").filter((agent) => IMPORTABLE_AGENTS.has(agent));
	return agents.length ? agents.join(",") : undefined;
}

export async function sanitizeRendererProperties(
	event: string,
	properties?: TelemetryProperties,
): Promise<TelemetryProperties> {
		if (ONBOARDING_EVENTS.has(event)) return sanitizeOnboardingProperties(event, properties);
	if (PERFORMANCE_EVENTS.has(event)) return sanitizePerformanceProperties(event, properties);
	if (isUiUsageEvent(event)) return sanitizeUiUsageProperties(event, properties);
	const safe: TelemetryProperties = {};
	switch (event) {
		case "ao.app.active":
			if (properties?.channel === "renderer") safe.channel = "renderer";
			break;
		case "ao.routes.viewed":
			if (typeof properties?.surface === "string" && properties.surface.trim() !== "") {
				safe.surface = properties.surface;
			}
			break;
		case "ao.app.loaded":
			break;
		case "ao.agents.missing":
			if (properties?.reason === "none_installed") safe.reason = properties.reason;
			break;
		case "ao.setup.checked":
			for (const key of ["git", "tmux", "gh", "gh_signed_in"] as const) {
				if (typeof properties?.[key] === "boolean") safe[key] = properties[key];
			}
			for (const key of ["agents_installed", "agents_signed_in"] as const) {
				const value = properties?.[key];
				if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100) safe[key] = value;
			}
			for (const key of ["agents_installed_ids", "agents_signed_in_ids"] as const) {
				const value = properties?.[key];
				if (typeof value === "string" && value.length <= 200 && /^(?:[a-z][a-z0-9-]{0,39}(?:,[a-z][a-z0-9-]{0,39})*)?$/.test(value)) safe[key] = value;
			}
			break;
		case "ao.agents.install_clicked":
			if (typeof properties?.agent === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(properties.agent)) safe.agent = properties.agent;
			break;
		case "ao.projects.added":
		case "ao.projects.removed":
		case "ao.tasks.created":
		case "ao.tasks.create_failed":
		case "ao.sessions.killed":
		case "ao.sessions.kill_failed":
		case "ao.settings.saved":
		case "ao.renderer.settings_save_failed": {
			const projectIDHash = await hashedTelemetryID(properties?.project_id);
			if (projectIDHash) safe.project_id_hash = projectIDHash;
			if ((event === "ao.tasks.create_failed" || event === "ao.tasks.created") && properties?.scope === "standalone") {
				safe.scope = "standalone";
			}
			break;
		}
		case "ao.renderer.cloud_orchestrator_spawn_succeeded":
		case "ao.renderer.cloud_orchestrator_spawn_failed": {
			// Cloud orchestrator spawns are the adoption signal for the hosted
			// offering's core loop; only a hashed project id rides along.
			const cloudProjectIDHash = await hashedTelemetryID(properties?.project_id);
			if (cloudProjectIDHash) safe.project_id_hash = cloudProjectIDHash;
			break;
		}
		case "ao.renderer.cloud_workers_viewed":
			// How many workers an orchestrator is coordinating when the human
			// looks: the count alone answers "do people use one worker or many".
			if (typeof properties?.worker_count === "number") safe.worker_count = properties.worker_count;
			break;
		case "ao.renderer.cloud_worker_opened":
			// Whether the click-through happens before or after a PR exists
			// separates "checking on a worker" from "reviewing its output".
			if (typeof properties?.has_pr === "boolean") safe.has_pr = properties.has_pr;
			break;
		case "ao.orchestrators.spawned":
		case "ao.orchestrators.spawn_failed": {
			const projectIDHash = await hashedTelemetryID(properties?.project_id);
			if (projectIDHash) safe.project_id_hash = projectIDHash;
			if (typeof properties?.source === "string" && ORCHESTRATOR_SPAWN_SOURCE_SET.has(properties.source)) safe.source = properties.source;
			if (event === "ao.orchestrators.spawn_failed") {
				if (typeof properties?.error_code === "string" && /^[A-Z0-9_]+$/.test(properties.error_code)) safe.error_code = properties.error_code;
				if (typeof properties?.http_status === "number" && Number.isInteger(properties.http_status) && properties.http_status >= 400 && properties.http_status <= 599) safe.http_status = properties.http_status;
			}
			break;
		}
		case "ao.automations.create_opened":
			break;
		case "ao.renderer.automation_create_succeeded":
		case "ao.renderer.automation_create_failed": {
			// Which kind of automation a prompt describes stays on the machine;
			// only the schedule shape and a size band ride along.
			const projectIDHash = await hashedTelemetryID(properties?.project_id);
			if (projectIDHash) safe.project_id_hash = projectIDHash;
			if (typeof properties?.schedule_preset === "string" && AUTOMATION_SCHEDULE_PRESET_SET.has(properties.schedule_preset)) {
				safe.schedule_preset = properties.schedule_preset;
			}
			if (typeof properties?.prompt_length_bucket === "string" && AUTOMATION_PROMPT_LENGTH_BUCKET_SET.has(properties.prompt_length_bucket)) {
				safe.prompt_length_bucket = properties.prompt_length_bucket;
			}
			break;
		}
		case "ao.artifacts.session_started":
		case "ao.artifacts.session_start_failed":
		case "ao.artifacts.publish_clicked":
		case "ao.artifacts.sign_in_prompt_shown":
		case "ao.artifacts.sign_in_clicked":
		case "ao.artifacts.published":
		case "ao.artifacts.publish_failed":
		case "ao.artifacts.publish_cancelled":
		case "ao.artifacts.publish_blocked":
		case "ao.artifacts.link_copied":
		case "ao.artifacts.unpublished":
			Object.assign(safe, sanitizeArtifactProperties(event, properties));
			break;
		case "ao.session_imports.offer_shown":
			if (typeof properties?.surface === "string" && SESSION_IMPORT_SURFACE_SET.has(properties.surface)) safe.surface = properties.surface;
			break;
		case "ao.session_imports.scan_completed":
			if (properties?.outcome === "succeeded" || properties?.outcome === "failed") safe.outcome = properties.outcome;
			for (const key of ["candidate_count", "duration_ms"] as const) {
				const value = nonNegativeNumber(properties?.[key]);
				if (value !== undefined) safe[key] = value;
			}
			break;
		case "ao.session_imports.completed": {
			if (typeof properties?.source === "string" && SESSION_IMPORT_SOURCE_SET.has(properties.source)) safe.source = properties.source;
			for (const key of ["created_count", "existing_count", "failed_count", "folder_count"] as const) {
				const value = nonNegativeNumber(properties?.[key]);
				if (value !== undefined) safe[key] = value;
			}
			const agents = agentList(properties?.agents);
			if (agents) safe.agents = agents;
			break;
		}
		case "ao.session_imports.first_opened": {
			if (typeof properties?.outcome === "string" && SESSION_IMPORT_OPEN_OUTCOME_SET.has(properties.outcome)) safe.outcome = properties.outcome;
			if (typeof properties?.agent === "string" && IMPORTABLE_AGENTS.has(properties.agent)) safe.agent = properties.agent;
			if (typeof properties?.error_code === "string" && /^[A-Z0-9_]+$/.test(properties.error_code)) safe.error_code = properties.error_code;
			const duration = nonNegativeNumber(properties?.duration_ms);
			if (duration !== undefined) safe.duration_ms = duration;
			break;
		}
		case "ao.notifications.opened":
			if (properties?.target === "pr" || properties?.target === "session") safe.target = properties.target;
			break;
		case "ao.renderer.topbar_action_clicked":
			if (typeof properties?.action === "string" && TOPBAR_ACTION_SET.has(properties.action)) safe.action = properties.action;
			if (typeof properties?.view === "string" && TOPBAR_VIEW_SET.has(properties.view)) safe.view = properties.view;
			break;
		case "ao.notifications.read":
		case "ao.renderer.notification_mark_read_failed":
			if (properties?.scope === "single" || properties?.scope === "all") safe.scope = properties.scope;
			break;
		case "ao.daemon.failed":
			if (typeof properties?.daemon_state === "string") safe.daemon_state = properties.daemon_state;
			if (typeof properties?.code === "string") safe.code = properties.code;
			if (typeof properties?.exit_code === "number") safe.exit_code = properties.exit_code;
			if (typeof properties?.signal === "string") safe.signal = properties.signal;
			// Read from the daemon's last output line in main; only the fixed reason is sent.
			if (typeof properties?.exit_reason === "string" && (DAEMON_EXIT_REASONS as readonly string[]).includes(properties.exit_reason)) safe.exit_reason = properties.exit_reason;
			break;
		case "ao.requests.failed":
			if (typeof properties?.operation === "string") safe.operation = properties.operation;
			if (typeof properties?.error_category === "string") safe.error_category = properties.error_category;
			if (typeof properties?.status === "number") safe.status = properties.status;
			// The daemon's stable error code, so expected states and real bugs at
			// the same status can be told apart. Never a message.
			if (typeof properties?.error_code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(properties.error_code)) safe.error_code = properties.error_code;
			break;
		case "ao.terminals.attach_failed":
			if (properties?.reason === "open_timeout" || properties?.reason === "pane_error") {
				safe.reason = properties.reason;
			}
			break;
		case "ao.renderer.agents_available": {
			// Agent ids come from AO's registry, never from user input.
			for (const key of ["installed_count", "authorized_count", "supported_count"] as const) {
				if (typeof properties?.[key] === "number") safe[key] = properties[key];
			}
			if (typeof properties?.authorized_agents === "string") safe.authorized_agents = properties.authorized_agents;
			break;
		}
		case "ao.editor.opened": {
			const projectIDHash = await hashedTelemetryID(properties?.project_id);
			if (projectIDHash) safe.project_id_hash = projectIDHash;
			if (typeof properties?.editor_id === "string" && EDITOR_ID_SET.has(properties.editor_id)) {
				safe.editor_id = properties.editor_id;
			}
			if (typeof properties?.target_kind === "string" && OPEN_TARGET_KIND_SET.has(properties.target_kind)) {
				safe.target_kind = properties.target_kind;
			}
			break;
		}
		case "ao.renderer.open_in_editor_failed": {
			const projectIDHash = await hashedTelemetryID(properties?.project_id);
			if (projectIDHash) safe.project_id_hash = projectIDHash;
			break;
		}
		case "ao.renderer.session_state_unknown":
			if (properties?.field === "status" || properties?.field === "activity") safe.field = properties.field;
			if (properties?.reason === "missing" || properties?.reason === "unrecognized") safe.reason = properties.reason;
			break;
		case "ao.projects.add_failed":
		case "ao.projects.clone_failed":
			if (typeof properties?.error_code === "string" && (/^[A-Z0-9_]+$/.test(properties.error_code) || properties.error_code === "unknown")) {
				safe.error_code = properties.error_code;
			}
			break;
		case "ao.usage.update_failures_daily":
			if (typeof properties?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(properties.day)) safe.day = properties.day;
			if (typeof properties?.failure_count === "number" && Number.isFinite(properties.failure_count) && properties.failure_count >= 0) {
				safe.failure_count = properties.failure_count;
			}
			break;
		case "ao.updates.failed":
		case "ao.updates.downloaded":
		case "ao.renderer.update_unsupported":
			// Version strings are release identifiers, not user data. The updater's
			// raw error message is deliberately absent: it can carry feed URLs and
			// local paths, so update-telemetry.ts maps it to error_category first.
			if (properties?.report === "daily") safe.report = "daily";
			if (typeof properties?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(properties.day)) safe.day = properties.day;
			if (typeof properties?.failure_count === "number" && Number.isFinite(properties.failure_count) && properties.failure_count >= 0) {
				safe.failure_count = properties.failure_count;
			}
			if (typeof properties?.to_version === "string") safe.to_version = properties.to_version;
			if (typeof properties?.error_category === "string") safe.error_category = properties.error_category;
			if (properties?.phase === "check" || properties?.phase === "download") safe.phase = properties.phase;
			if (properties?.trigger === "automatic" || properties?.trigger === "manual") safe.trigger = properties.trigger;
			for (const key of ["differential_eligible", "fallback"] as const) {
				if (typeof properties?.[key] === "boolean") safe[key] = properties[key];
			}
			if (properties?.transfer_mode === "differential" || properties?.transfer_mode === "full") {
				safe.transfer_mode = properties.transfer_mode;
			}
			for (const key of ["transferred_bytes", "target_bytes"] as const) {
				const value = properties?.[key];
				if (typeof value === "number" && Number.isFinite(value) && value >= 0) safe[key] = value;
			}
			break;
		case "ao.mobile.connect_opened":
			// Whether the bridge was already on when the modal opened separates
			// "came to set this up" from "came back to re-scan the QR".
			if (typeof properties?.bridge_enabled === "boolean") safe.bridge_enabled = properties.bridge_enabled;
			break;
		case "ao.renderer.update_channel_changed":
			// Closed vocabulary on both ends. A feature build's PR number or branch
			// name is deliberately absent: it names unreleased work.
			for (const key of ["from_channel", "to_channel"] as const) {
				const value = properties?.[key];
				if (value === "stable" || value === "nightly" || value === "feature" || value === "unknown") {
					safe[key] = value;
				}
			}
			break;
		case "ao.support.opened":
			break;
		case "ao.renderer.support_submitted":
			// The report's summary, details, and diagnostics block are the user's own
			// words and machine state. Only the chosen destination and whether the
			// hand-off worked are reported.
			if (properties?.destination === "agent" || properties?.destination === "terminal" || properties?.destination === "github" || properties?.destination === "discord" || properties?.destination === "email") {
				safe.destination = properties.destination;
			}
			if (properties?.outcome === "succeeded" || properties?.outcome === "failed") safe.outcome = properties.outcome;
			break;
		case "ao.renderer.review_auto_review_toggled":
			// The session-scoped switch duplicates a project-level setting, so
			// whether anyone reaches for it decides if it stays a separate control.
			if (typeof properties?.enabled === "boolean") safe.enabled = properties.enabled;
			break;
		case "ao.mobile.bridge_toggled":
			// The host, port, and connection password in the QR never leave the
			// machine: only the direction of the switch and whether it worked.
			if (typeof properties?.enabled === "boolean") safe.enabled = properties.enabled;
			if (properties?.outcome === "succeeded" || properties?.outcome === "failed") safe.outcome = properties.outcome;
			break;
		case "ao.renderer.session_management_summary": {
			const numericKeys = [
				"measurement_schema_version",
				"window_duration_seconds",
				"orchestrator_active_seconds",
				"worker_active_seconds",
				"transition_orchestrator_to_worker_count",
				"transition_orchestrator_same_count",
				"transition_orchestrator_switch_count",
				"transition_worker_to_orchestrator_count",
				"transition_worker_same_count",
				"transition_worker_switch_count",
				"manual_worker_open_count",
				"direct_worker_chat_steer_count",
				"direct_worker_terminal_input_burst_count",
				"direct_worker_lifecycle_action_count",
				"pattern_orchestrator_worker_orchestrator_count",
				"pattern_orchestrator_multiple_workers_count",
			] as const;
			for (const key of numericKeys) {
				const value = properties?.[key];
				if (typeof value === "number" && Number.isFinite(value) && value >= 0) safe[key] = value;
			}
			if (typeof properties?.window_id === "string" && /^[0-9a-f-]{36}$/i.test(properties.window_id)) {
				safe.window_id = properties.window_id;
			}
			if (properties?.flush_reason === "interval" || properties?.flush_reason === "startup") {
				safe.flush_reason = properties.flush_reason;
			}
			break;
		}
	}
	return safe;
}

function exceptionName(error: unknown): string {
	if (error instanceof Error && error.name.trim() !== "") return error.name.trim();
	if (typeof error === "string") return "string";
	return "unknown";
}

export async function sanitizeRendererExceptionProperties(
	error: unknown,
	properties?: TelemetryProperties,
): Promise<TelemetryProperties> {
	const safe: TelemetryProperties = {
		error_name: exceptionName(error),
	};
	return { ...safe, ...(await sanitizeRendererContextProperties(properties)) };
}

export function bindRendererErrorHandlers(): void {}

export async function initTelemetry(): Promise<boolean> { return false; }

/**
 * Acknowledges the renderer part of failure-reporting cleanup. Renderer fault
 * intake forwards directly through preload and owns no durable or retry queue;
 * Renderer capture owns no durable queue.
 */
export function clearRendererTelemetryQueues(): void {}

// Failure-reporting enablement is enforced in preload/main. It never opts the
// independent renderer capture policy.
export function applyRendererTelemetryPolicy(_enabled: boolean): void {}

/**
 * Compatibility entrypoint for pagehide event call sites.
 */
export function captureRendererEventOnUnload(_event: string, _properties?: Record<string, unknown>): boolean { return false; }
export async function captureRendererEvent(_event: string, _properties?: Record<string, unknown>): Promise<boolean> { return false; }
export async function captureRendererException(_error: unknown, _properties?: Record<string, unknown>, _event?: ErrorEvent): Promise<void> {}
export async function addRendererExceptionStep(_message: string, _properties?: Record<string, unknown>): Promise<void> {}

export { routeSurface };
