import { beforeEach, describe, expect, it } from "vitest";
import type { ChatSkill } from "../types/conversation";
import { readChatSkills, rememberChatSkills, REMEMBERED_SKILL_PROJECTS } from "./chat-settings-template";

const skill = (name: string): ChatSkill => ({ name, displayName: name, source: "agent" });

describe("remembered chat skills", () => {
	beforeEach(() => window.localStorage.clear());

	it("prefers the project's own list over the agent-wide one", () => {
		rememberChatSkills("claude-code", [skill("repo-a")], "project-a");
		rememberChatSkills("claude-code", [skill("repo-b")], "project-b");

		expect(readChatSkills("claude-code", "project-a")).toEqual([skill("repo-a")]);
		expect(readChatSkills("claude-code", "project-b")).toEqual([skill("repo-b")]);
		// A new chat in a project no session has run in yet gets the latest list.
		expect(readChatSkills("claude-code", "project-c")).toEqual([skill("repo-b")]);
		expect(readChatSkills("claude-code")).toEqual([skill("repo-b")]);
	});

	it("forgets a project's skills once it reports none", () => {
		rememberChatSkills("claude-code", [skill("removed")], "project-a");
		rememberChatSkills("claude-code", [], "project-a");

		expect(readChatSkills("claude-code", "project-a")).toEqual([]);
	});

	it("keeps only the most recently used projects' lists", () => {
		for (let index = 0; index <= REMEMBERED_SKILL_PROJECTS; index += 1) {
			rememberChatSkills("claude-code", [skill(`repo-${index}`)], `project-${index}`);
		}
		// The oldest project's list was dropped; it falls back to the agent-wide one.
		expect(readChatSkills("claude-code", "project-0")).toEqual([skill(`repo-${REMEMBERED_SKILL_PROJECTS}`)]);
		expect(readChatSkills("claude-code", "project-1")).toEqual([skill("repo-1")]);
	});

	it("counts a project as used when its unchanged list is reported again", () => {
		for (let index = 0; index < REMEMBERED_SKILL_PROJECTS; index += 1) {
			rememberChatSkills("claude-code", [skill(`repo-${index}`)], `project-${index}`);
		}
		// Opening a chat in the oldest project again reports the same list.
		rememberChatSkills("claude-code", [skill("repo-0")], "project-0");
		rememberChatSkills("claude-code", [skill("repo-new")], "project-new");

		expect(readChatSkills("claude-code", "project-0")).toEqual([skill("repo-0")]);
		// The least recently used project is the one dropped.
		expect(readChatSkills("claude-code", "project-1")).toEqual([skill("repo-new")]);
	});

	it("keeps each agent apart", () => {
		rememberChatSkills("claude-code", [skill("claude")], "project-a");
		rememberChatSkills("codex", [skill("codex")], "project-a");

		expect(readChatSkills("claude-code", "project-a")).toEqual([skill("claude")]);
		expect(readChatSkills("codex", "project-a")).toEqual([skill("codex")]);
	});
});
