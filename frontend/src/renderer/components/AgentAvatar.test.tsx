import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentAvatar } from "./AgentAvatar";
import geminiLogo from "../assets/agents/gemini.svg";

describe("AgentAvatar", () => {
	it("uses the default icon and label for OpenCode, Aider, and unknown saved harnesses", () => {
		const { container } = render(
			<>
				<AgentAvatar provider="opencode" />
				<AgentAvatar provider="aider" />
				<AgentAvatar provider="not-a-harness" />
			</>,
		);

		const opencode = screen.getByRole("img", { name: "opencode" });
		const aider = screen.getByRole("img", { name: "aider" });
		const unknown = screen.getByRole("img", { name: "not-a-harness" });
		expect(opencode.tagName).toBe("SPAN");
		expect(opencode).toHaveAttribute("aria-label", "opencode");
		expect(opencode).toHaveAttribute("title", "opencode");
		expect(opencode).toHaveClass("text-muted-foreground");
		expect(opencode.textContent).toBe("O");
		expect(aider.tagName).toBe("SPAN");
		expect(aider).toHaveAttribute("aria-label", "aider");
		expect(aider).toHaveAttribute("title", "aider");
		expect(aider).toHaveClass("text-muted-foreground");
		expect(aider.textContent).toBe("A");
		expect(unknown.tagName).toBe(aider.tagName);
		expect(unknown.className).toBe(aider.className);
		expect(unknown.textContent).toBe("N");
		expect(container.querySelectorAll("[role=img]")).toHaveLength(3);
	});

	it("renders a single mark when the brand reads on both themes", () => {
		render(<AgentAvatar provider="gemini" />);

		expect(screen.getByRole("img", { name: "gemini" })).toHaveAttribute("src", geminiLogo);
	});

	it("gives every harness a theme-safe brand mark", () => {
		const providers = ["claude-code", "codex", "gemini"];
		render(
			<>
				{providers.map((provider) => (
					<AgentAvatar key={provider} provider={provider} />
				))}
			</>,
		);

		for (const provider of providers) {
			const mark = screen.getByRole("img", { name: provider });
			expect(mark.tagName === "IMG" || mark.querySelectorAll("img").length === 2).toBe(true);
		}
	});
});
