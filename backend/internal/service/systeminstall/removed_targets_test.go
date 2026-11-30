package systeminstall

import (
	"slices"
	"testing"
)

// P3b wave 4a removed 39 harnesses; none may stay installable or updatable.
func TestRemovedHarnessesAreNotInstallTargets(t *testing.T) {
	removed := []string{
		"aider", "amp", "agy", "auggie", "autohand", "cline", "codewhale", "command-code", "continue",
		"copilot", "crush", "cursor", "deepseek-harness", "devin", "docker-agent", "droid", "fx", "goose",
		"grok", "hermes", "kilocode", "kimchi", "kimi", "kiro", "mastra-code", "memcode", "mimo-code",
		"minimax-code", "muse", "omp", "open-interpreter", "openhands", "pi", "prime-agent", "qwen",
		"stakpak", "tau", "unreal-agent", "vibe",
	}
	for _, id := range removed {
		target := Target(id)
		if Valid(target) || IsAgentTarget(target) || IsSystemTarget(target) {
			t.Errorf("removed harness %q is still an install target", id)
		}
	}
	want := []Target{TargetClaudeCode, TargetCodex, TargetOpencode, TargetOpencodeV2, TargetGemini}
	if !slices.Equal(agentTargets, want) {
		t.Fatalf("agentTargets = %v, want %v", agentTargets, want)
	}
}
