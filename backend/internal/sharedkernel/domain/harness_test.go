package domain

import "testing"

func TestOpenCodeV2HarnessIsKnownAndDistinct(t *testing.T) {
	if HarnessOpenCodeV2 != AgentHarness("opencode-v2") {
		t.Fatalf("HarnessOpenCodeV2 = %q, want opencode-v2", HarnessOpenCodeV2)
	}
	if HarnessOpenCodeV2 == HarnessOpenCode {
		t.Fatal("OpenCode 2 harness must remain distinct from OpenCode 1")
	}
	for _, harness := range []AgentHarness{HarnessOpenCode, HarnessOpenCodeV2} {
		if !harness.IsKnown() {
			t.Fatalf("%q.IsKnown() = false, want true", harness)
		}
	}
}
