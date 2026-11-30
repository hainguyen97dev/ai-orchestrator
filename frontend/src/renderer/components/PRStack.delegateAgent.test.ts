import { describe, expect, it } from "vitest";
import { delegateAgent } from "./PRStack";

describe("delegateAgent", () => {
	it("passes kept harness ids through and drops the rest", () => {
		expect(delegateAgent("codex")).toBe("codex");
		expect(delegateAgent("gemini")).toBe("gemini");
		expect(delegateAgent("fake")).toBeUndefined();
		expect(delegateAgent("aider")).toBeUndefined();
	});
});
