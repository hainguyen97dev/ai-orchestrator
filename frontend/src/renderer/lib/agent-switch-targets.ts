// Agents a Chat session can switch to: the ones with a structured Chat driver.
export const CHAT_SWITCH_TARGETS = [
	"claude-code", "codex", "opencode", "opencode-v2",
] as const;
// Agents a Terminal session can switch to: Chat agents with a terminal driver.
// Gemini CLI is no longer supported.
export const TERMINAL_SWITCH_TARGETS = [...CHAT_SWITCH_TARGETS] as const;
// No kept terminal target is one-shot.
export const TERMINAL_ONE_SHOT_TARGETS: ReadonlySet<string> = new Set();
