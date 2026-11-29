import { describe, expect, it } from "vitest";
import {
	DEFAULT_SETUP_STEP_TIMEOUT_MINUTES,
	parseLocalScriptStep,
	parseTimedScriptCommand,
	scriptStepTimeoutMinutes,
	serializeLocalScriptStep,
	timedScriptCommand,
} from "./project-script-steps";

describe("project script steps", () => {
	it("round-trips each step's own time limit as its first line", () => {
		expect(timedScriptCommand(undefined, "x")).toBe("x");
		expect(parseTimedScriptCommand("# ao-timeout: 5m\nx")).toEqual({ minutes: 5, command: "x" });
		expect(parseLocalScriptStep("# ao-timeout: 3m\nnpm ci")).toEqual({ command: "npm ci", folder: "", timeout: "3" });
		expect(parseLocalScriptStep("# a comment\nls")).toEqual({ command: "# a comment\nls", folder: "" });
		expect(serializeLocalScriptStep({ command: "npm ci", folder: "", timeout: "3" })).toBe("# ao-timeout: 3m\nnpm ci");
		expect(serializeLocalScriptStep({ command: "npm ci", folder: "", timeout: "" })).toBe("npm ci");
	});

	it("keeps a typed limit equal to a default, as Setup and Cleanup defaults differ", () => {
		expect(serializeLocalScriptStep({ command: "make down", folder: "", timeout: "10" })).toBe("# ao-timeout: 10m\nmake down");
		expect(parseLocalScriptStep("# ao-timeout: 10m\nmake down")).toEqual({ command: "make down", folder: "", timeout: "10" });
		expect(timedScriptCommand(DEFAULT_SETUP_STEP_TIMEOUT_MINUTES, "npm ci")).toBe("# ao-timeout: 30m\nnpm ci");
	});

	it("accepts a time limit of 1 to 120 whole minutes", () => {
		expect(scriptStepTimeoutMinutes("")).toBeUndefined();
		expect(scriptStepTimeoutMinutes(" 1 ")).toBe(1);
		expect(scriptStepTimeoutMinutes("120")).toBe(120);
		for (const bad of ["0", "121", "1.5", "-3", "ten"]) expect(scriptStepTimeoutMinutes(bad)).toBeNull();
	});
});
