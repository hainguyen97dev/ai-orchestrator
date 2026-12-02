import { AGENT_OPTIONS, agentLabel } from "./agent-options";

describe("AGENT_OPTIONS", () => {
	it("contains only supported harnesses without duplicates", () => {
		expect(AGENT_OPTIONS).toEqual(["claude-code", "codex", "gemini"]);
		expect(new Set(AGENT_OPTIONS).size).toBe(AGENT_OPTIONS.length);
	});

	it("labels supported agents", () => {
		expect(agentLabel("claude-code")).toBe("Claude Code");
		expect(agentLabel("codex")).toBe("Codex");
		expect(agentLabel("gemini")).toBe("Gemini CLI");
	});
});
