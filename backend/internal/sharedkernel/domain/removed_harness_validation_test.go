package domain

import "testing"

func TestRemovedHarnessesAreRejectedAsUnknown(t *testing.T) {
	for _, harness := range []AgentHarness{"aider", "opencode", "opencode-v2"} {
		if harness.IsKnown() {
			t.Errorf("AgentHarness(%q).IsKnown() = true, want false so spawn validation rejects it as unknown", harness)
		}
	}
}
