// Onboarding action and outcome vocabulary used by renderer onboarding state.

/** Things a person starts during onboarding that can fail and be retried. */
export const ONBOARDING_ACTIONS = [
	"dependency_install",
	"gh_install",
	"gh_sign_in",
	"agent_install",
	"agent_sign_in",
	"cloud_sign_in",
] as const;
export type OnboardingAction = (typeof ONBOARDING_ACTIONS)[number];

/** Why an onboarding action did not succeed. */
export const ONBOARDING_FAILURE_REASONS = [
	"start_failed",
	"install_failed",
	"interrupted",
	"unsupported",
	"lost_contact",
	"not_signed_in",
	"cleanup_failed",
	"request_failed",
	"documentation",
	"other",
] as const;
export type OnboardingFailureReason = (typeof ONBOARDING_FAILURE_REASONS)[number];
