package sessionmanager

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// L1 F-16 removed the importer for Kimi, but sessions already imported from it
// keep resuming. Resume must not ask the importer to re-read a history it no
// longer reads, which would log a warning on every open.
func TestResumeSkipsArchiveRefreshForHarnessWithoutImporter(t *testing.T) {
	for _, tc := range []struct {
		harness domain.AgentHarness
		calls   int
	}{
		{domain.HarnessKimi, 0},
		{domain.HarnessCodex, 1},
	} {
		t.Run(string(tc.harness), func(t *testing.T) {
			root := t.TempDir()
			if err := os.WriteFile(filepath.Join(root, "source-native"), []byte("synthetic"), 0o600); err != nil {
				t.Fatal(err)
			}
			agent := &terminalImportAgent{native: true}
			manager, store, _ := newExitedResumeManager(t, &fakeRuntime{}, agent)
			record := seedRecoveryImport(t, store, root, "")
			record.Harness = tc.harness
			store.sessions[record.ID] = record
			archive := &recoveryArchiveRefresher{}
			manager.SetImportArchiveRefresher(archive)
			if _, err := manager.ResumeAgentWithMode(context.Background(), record.ID); err != nil {
				t.Fatal(err)
			}
			if archive.calls != tc.calls {
				t.Fatalf("archive refreshes = %d, want %d", archive.calls, tc.calls)
			}
		})
	}
}
