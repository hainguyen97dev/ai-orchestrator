// Telemetry keeps linking a website visit to an app user by its PostHog distinct
// id (see renderer/lib/telemetry.ts). The AO Cloud account types that used to
// live here are gone with the sign-in; this check goes with the telemetry
// cleanup (F-17).

// The shape the website's return page itself enforces. The placeholder ids
// PostHog never merges are refused too: a link joins two people for good.
const WEB_DISTINCT_ID_PATTERN = /^[A-Za-z0-9._$:-]{1,200}$/;
const NOT_A_VISITOR_ID = new Set([
	"anonymous",
	"guest",
	"distinctid",
	"distinct_id",
	"id",
	"not_authenticated",
	"email",
	"undefined",
	"true",
	"false",
	"null",
	"0",
	"nan",
	"none",
	"nil",
	"$posthog_cookieless",
]);

/** Whether a value is a website visitor id the desktop app may link. */
export function isWebDistinctId(value: unknown): value is string {
	return typeof value === "string" && WEB_DISTINCT_ID_PATTERN.test(value) && !NOT_A_VISITOR_ID.has(value.toLowerCase());
}
