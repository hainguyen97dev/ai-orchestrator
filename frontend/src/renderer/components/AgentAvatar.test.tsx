import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentAvatar } from "./AgentAvatar";
import geminiLogo from "../assets/agents/gemini.svg";

function themeSources(name: string) {
	const mark = screen.getByRole("img", { name });
	return Array.from(mark.querySelectorAll("img"), (img) => img.getAttribute("src"));
}

describe("AgentAvatar", () => {
	it("uses the default icon and label for an unknown or removed harness", () => {
		const { container } = render(
			<>
				<AgentAvatar provider="aider" />
				<AgentAvatar provider="not-a-harness" />
			</>,
		);

		const aider = screen.getByRole("img", { name: "aider" });
		const unknown = screen.getByRole("img", { name: "not-a-harness" });
		expect(aider.tagName).toBe("SPAN");
		expect(aider).toHaveAttribute("aria-label", "aider");
		expect(aider).toHaveAttribute("title", "aider");
		expect(aider).toHaveClass("text-muted-foreground");
		expect(aider.textContent).toBe("A");
		expect(unknown.tagName).toBe(aider.tagName);
		expect(unknown.className).toBe(aider.className);
		expect(unknown.textContent).toBe("N");
		expect(container.querySelectorAll("[role=img]")).toHaveLength(2);
	});

	it("renders a single mark when the brand reads on both themes", () => {
		render(<AgentAvatar provider="gemini" />);

		expect(screen.getByRole("img", { name: "gemini" })).toHaveAttribute("src", geminiLogo);
	});

	it("gives every harness a theme-safe brand mark", () => {
		const providers = ["claude-code", "codex", "gemini", "opencode", "opencode-v2"];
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

	it("reuses the OpenCode brand marks for OpenCode 2", () => {
		render(
			<>
				<AgentAvatar provider="opencode" />
				<AgentAvatar provider="opencode-v2" />
			</>,
		);

		expect(themeSources("opencode-v2")).toEqual(themeSources("opencode"));
	});
});
