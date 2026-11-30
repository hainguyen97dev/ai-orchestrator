package domain

import "testing"

func TestRemovedHarnessAiderIsRejectedAsUnknown(t *testing.T) {
	if AgentHarness("aider").IsKnown() {
		t.Fatal(`AgentHarness("aider").IsKnown() = true, want false so spawn validation rejects it as unknown`)
	}
}
