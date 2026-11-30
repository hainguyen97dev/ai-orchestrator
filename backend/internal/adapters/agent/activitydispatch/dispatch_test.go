package activitydispatch

import (
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// Every deriver key must be a known harness name except fake, whose deriver is
// retained for test fixtures and historical callbacks even though the harness is
// no longer user-selectable. SupportsHarness equates tokens and harnesses, so any
// other drift would silently report a hooked harness as hook-less.
func TestDeriverTokensAreKnownHarnesses(t *testing.T) {
	for token := range Derivers {
		if token == string(domain.HarnessFake) {
			continue
		}
		if !domain.AgentHarness(token).IsKnown() {
			t.Errorf("deriver token %q is not a known AgentHarness", token)
		}
	}
}

func TestOpenCodeV2DispatchesManagedPluginActivity(t *testing.T) {
	got, ok := Derive("opencode-v2", "permission-blocked", []byte(`{"session_id":"ses_v2"}`))
	if !ok || got != domain.ActivityBlocked {
		t.Fatalf("Derive(opencode-v2, permission-blocked) = (%q, %v), want (%q, true)", got, ok, domain.ActivityBlocked)
	}
}

// SessionStart fires on resume and clear as well as startup, and a native
// restore delivers no prompt, so it must report no activity. A restored session
// at an empty prompt would otherwise read as working until the user's next turn.
func TestCommandCodeSessionStartCarriesMetadataOnly(t *testing.T) {
	got, ok := Derive("command-code", "session-start", []byte(`{"session_id":"native-1"}`))
	if ok {
		t.Fatalf("Derive(command-code, session-start) = (%q, true), want no activity signal", got)
	}
}

func TestSupportsHarness(t *testing.T) {
	for _, h := range []domain.AgentHarness{domain.HarnessCodex, domain.HarnessClaudeCode, domain.HarnessOpenCode, domain.HarnessOpenCodeV2, domain.HarnessGemini} {
		if !SupportsHarness(h) {
			t.Errorf("SupportsHarness(%q) = false, want true", h)
		}
	}
	// Harnesses with no callback pipeline must read as unsupported.
	for _, h := range []domain.AgentHarness{domain.AgentHarness("")} {
		if SupportsHarness(h) {
			t.Errorf("SupportsHarness(%q) = true, want false", h)
		}
	}
}

func TestSignalCoverageForHarness(t *testing.T) {
	tests := []struct {
		harness domain.AgentHarness
		want    SignalCoverage
	}{
		{domain.HarnessClaudeCode, SignalCoverageComplete},
		{domain.HarnessCodex, SignalCoverageComplete},
		{domain.HarnessGemini, SignalCoverageComplete},
		{domain.HarnessOpenCode, SignalCoverageComplete},
		{domain.HarnessOpenCodeV2, SignalCoverageComplete},
		{domain.AgentHarness("aider"), SignalCoverageNone},
	}

	for _, tt := range tests {
		t.Run(string(tt.harness), func(t *testing.T) {
			if got := CoverageForHarness(tt.harness); got != tt.want {
				t.Fatalf("CoverageForHarness(%q) = %v, want %v", tt.harness, got, tt.want)
			}
		})
	}
}

func TestFullySupportsHarnessRequiresCompleteCoverage(t *testing.T) {
	if !FullySupportsHarness(domain.HarnessClaudeCode) {
		t.Fatal("FullySupportsHarness(claude-code) = false, want true")
	}
	if FullySupportsHarness(domain.AgentHarness("aider")) {
		t.Fatal("FullySupportsHarness(aider) = true, want false for a removed harness")
	}
}
