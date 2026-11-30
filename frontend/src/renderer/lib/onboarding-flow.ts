import type { OnboardingStep } from "./onboarding-steps";

// Whether onboarding is showing now: the first-run window or a guided tour
// step. Kept apart from onboarding telemetry so the UI can query it directly.

let windowOpen = false;
let tourStep: OnboardingStep | undefined;
export function setOnboardingWindowOpen(open: boolean): void {
	windowOpen = open;
}

export function onboardingWindowOpen(): boolean {
	return windowOpen;
}

/** The tour step showing now, or undefined; set by GuidedTour. */
export function setOnboardingTourStep(step: OnboardingStep | undefined): void {
	tourStep = step;
}

/**
 * Whether onboarding is showing now: the first-run window or a tour step.
 * Setup that can also be reached later (the clone dialog's GitHub panel)
 * reports to the funnel only then.
 */
export function onboardingInProgress(): boolean {
	return windowOpen || tourStep !== undefined;
}

/** Test seam: forgets this launch's state. */
export function resetOnboardingFlowForTests(): void {
	windowOpen = false;
	tourStep = undefined;
}
