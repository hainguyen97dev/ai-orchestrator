package domain

// AgentHarness identifies which agent CLI/runtime a session drives.
type AgentHarness string

// Supported agent harnesses.
const (
	HarnessClaudeCode AgentHarness = "claude-code"
	HarnessCodex      AgentHarness = "codex"
	HarnessOpenCode   AgentHarness = "opencode"
	HarnessOpenCodeV2 AgentHarness = "opencode-v2"
	HarnessGemini     AgentHarness = "gemini"
	// HarnessFake is retained for existing test fixtures and historical session rows.
	HarnessFake AgentHarness = "fake"
)

// AllHarnesses lists every supported harness. It is the canonical set used to
// validate user-supplied harness names (e.g. per-project role overrides).
var AllHarnesses = []AgentHarness{HarnessClaudeCode, HarnessCodex, HarnessOpenCode, HarnessOpenCodeV2, HarnessGemini}

// ChatOnly reports whether h has no terminal interface, so every session on it
// runs in Chat. No supported harness is chat-only.
func (h AgentHarness) ChatOnly() bool { return false }

// IsKnown reports whether h is one of the supported harnesses.
func (h AgentHarness) IsKnown() bool {
	for _, k := range AllHarnesses {
		if h == k {
			return true
		}
	}
	return false
}
