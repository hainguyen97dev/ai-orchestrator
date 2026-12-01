import { AGENT_OPTIONS, agentLabel } from "./agent-options";

describe("AGENT_OPTIONS", () => {
	it("contains only supported harnesses without duplicates", () => {
		expect(AGENT_OPTIONS).toEqual(["claude-code", "codex", "opencode", "opencode-v2", "gemini"]);
		expect(new Set(AGENT_OPTIONS).size).toBe(AGENT_OPTIONS.length);
	});

	it("exposes OpenCode 2 as a distinct worker option", () => {
		expect(AGENT_OPTIONS).toContain("opencode-v2");
		expect(agentLabel("opencode-v2")).toBe("OpenCode 2");
		expect(agentLabel("opencode")).toBe("OpenCode");
	});
});
