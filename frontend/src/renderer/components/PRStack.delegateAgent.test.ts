import { describe, expect, it } from "vitest";
import { delegateAgent } from "./PRStack";

describe("delegateAgent", () => {
	it("passes kept harness ids through and drops the rest", () => {
		expect(delegateAgent("claude-code")).toBe("claude-code");
		expect(delegateAgent("codex")).toBe("codex");
		expect(delegateAgent("gemini")).toBe("gemini");
		expect(delegateAgent("opencode")).toBeUndefined();
		expect(delegateAgent("opencode-v2")).toBeUndefined();
		expect(delegateAgent("fake")).toBeUndefined();
	});
});
