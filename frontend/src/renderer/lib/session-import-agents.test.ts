import { expect, it } from "vitest";
import { IMPORTABLE_AGENTS } from "./session-import-agents";

it("offers only the sources whose importers remain", () => {
	expect([...IMPORTABLE_AGENTS].sort()).toEqual(["claude-code", "codex", "gemini"]);
});
