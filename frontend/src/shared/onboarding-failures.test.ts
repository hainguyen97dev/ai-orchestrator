import { expect, it } from "vitest";
import { ONBOARDING_ACTIONS, ONBOARDING_FAILURE_REASONS } from "./onboarding-failures";

it("keeps onboarding action and outcome vocabularies unique", () => {
	expect(new Set(ONBOARDING_ACTIONS).size).toBe(ONBOARDING_ACTIONS.length);
	expect(new Set(ONBOARDING_FAILURE_REASONS).size).toBe(ONBOARDING_FAILURE_REASONS.length);
	expect(ONBOARDING_ACTIONS).toContain("agent_sign_in");
	expect(ONBOARDING_FAILURE_REASONS).toContain("not_signed_in");
});
