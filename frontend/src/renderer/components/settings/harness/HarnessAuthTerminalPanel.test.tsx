import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HarnessAuthTerminalPanel, type AuthTerminalWorkflow } from "./HarnessAuthTerminalPanel";

const terminalProps = vi.hoisted(() => ({ suppressLoginDim: undefined as boolean | undefined }));

vi.mock("../../TerminalPane", () => ({
	TerminalPane: ({ suppressLoginDim }: { suppressLoginDim?: boolean }) => {
		terminalProps.suppressLoginDim = suppressLoginDim;
		return <div />;
	},
}));

const workflow: AuthTerminalWorkflow = {
	agentId: "codex",
	action: "login",
	terminal: { createdAt: "2026-11-22T00:00:00Z", handleId: "cline-login", title: "Cline login", workingDir: "." },
	guidance: "",
	phase: "running",
	startedAt: 0,
};

describe("HarnessAuthTerminalPanel", () => {
	it.each([
		["codex", "login", false],
	] as const)("scopes dim suppression for %s %s", (agentId, action, expected) => {
		render(<HarnessAuthTerminalPanel workflow={{ ...workflow, agentId, action }} onClose={vi.fn()} onRetry={vi.fn()} onTerminalState={vi.fn()} />);
		expect(terminalProps.suppressLoginDim).toBe(expected);
	});
});
