import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import type { AgentId } from "../../../lib/agent-options";
import { agentReadiness } from "../../../test/agent-readiness-fixtures";
import { describeHarness } from "./describe-harness";

describe("configured harness authentication summary", () => {
	it.each(["claude-code", "codex", "gemini"] as const)("uses a neutral label for %s", (agentId) => {
		expect(summary(agentId)).toBe("settings.harness.installed");
	});

	it("keeps a renewable Claude token connected", () => {
		expect(summary("claude-code", "provider_validation", "token_renewal_pending")).toBe("settings.harness.loggedIn");
	});





	// Mastra Code reports credentials it could not confirm with the selected
	// provider, including a provider limit, without claiming a signed-in state.

});

// The Account and Health tabs both read this tone, so they never disagree.
describe("harness sign-in tone", () => {
	it("is green only for a fresh, successful sign-in check", () => {
		expect(tone({ authentication: "authorized" })).toBe("ok");
		expect(tone({ authentication: "authorized", freshness: "stale" })).toBe("off");
		expect(tone({ authentication: "authorized", freshness: "checking" })).toBe("off");
		expect(tone({ authentication: "authorized" }, true)).toBe("off");
		expect(tone({ authentication: "unauthorized" })).toBe("error");
		expect(tone({ authentication: "configured" })).toBe("off");
	});
});

function tone(options: Parameters<typeof agentReadiness>[2], authCheckFailed = false) {
	return describeHarness({
		agentId: "codex", readinessAgent: agentReadiness("codex", "codex", options), t: ((key: string) => key) as TFunction, language: "en",
		installed: true, pending: false, readinessPending: false, readinessFailed: false,
		authPlansPending: false, authPlansFailed: false, authWorkflow: null, authCheckFailed,
	}).authTone;
}


function summary(agentId: AgentId, method?: string, code?: string) {
	return describe_(agentId, method, code).authSummary;
}

function describe_(agentId: AgentId, method?: string, code?: string, authentication: "configured" | "authorized" = "configured") {
	const readinessAgent = agentReadiness(agentId, agentId, { authentication });
	if (method && code) readinessAgent.authentication.diagnostics = [{
		method, code, reason: "Test observation", checkedAt: "2026-10-10T10:00:00Z", cached: false, durationMs: 0,
	}];
	return describeHarness({
		agentId, readinessAgent, t: ((key: string) => key) as TFunction, language: "en",
		installed: true, pending: false, readinessPending: false, readinessFailed: false,
		authPlansPending: false, authPlansFailed: false, authWorkflow: null,
	});
}
