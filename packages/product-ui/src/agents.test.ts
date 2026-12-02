import { describe, expect, it } from "vitest";
import { AGENT_OPTIONS, agentLabel, getAgentIdentity } from "./agents";

describe("agent identities", () => {
	it("keeps only Claude Code, Codex, and Gemini selectable with their labels", () => {
		expect(AGENT_OPTIONS).toEqual(["claude-code", "codex", "gemini"]);
		expect(agentLabel("claude-code")).toBe("Claude Code");
		expect(agentLabel("codex")).toBe("Codex");
		expect(agentLabel("gemini")).toBe("Gemini CLI");
		expect(getAgentIdentity("claude-code")).toMatchObject({
			id: "claude-code",
			label: "Claude Code",
			logoKey: "claude-code",
			initial: "C",
		});
		expect(getAgentIdentity("codex")).toMatchObject({
			id: "codex",
			label: "Codex",
			logoKey: "codex",
			initial: "C",
		});
		expect(getAgentIdentity("gemini")).toMatchObject({
			id: "gemini",
			label: "Gemini CLI",
			logoKey: "gemini",
			initial: "G",
		});
	});

	it("keeps historical OpenCode IDs renderable through the generic fallback", () => {
		for (const provider of ["opencode", "opencode-v2"]) {
			expect(agentLabel(provider)).toBe(provider);
			expect(getAgentIdentity(provider)).toEqual({
				id: provider,
				label: provider,
				initial: "O",
			});
		}
	});
});
