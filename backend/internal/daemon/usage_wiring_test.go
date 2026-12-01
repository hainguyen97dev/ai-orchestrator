package daemon

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	usagepipeline "github.com/hainguyen97dev/ai-orchestrator/backend/internal/observe/usage"
	usagesvc "github.com/hainguyen97dev/ai-orchestrator/backend/internal/service/usage"
)

// TestUsagePipelineWatchRootsIncludesCodexWrites catches daemon wiring that
// registers Codex sources but omits their root from the file watcher.
func TestUsagePipelineWatchRootsIncludesCodexWrites(t *testing.T) {
	codexSessions := t.TempDir()
	rolloutDir := filepath.Join(codexSessions, "2026", "12", "01")
	if err := os.MkdirAll(rolloutDir, 0o700); err != nil {
		t.Fatal(err)
	}
	wirePath := filepath.Join(rolloutDir, "rollout-native-1.jsonl")
	if err := os.WriteFile(wirePath, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	roots := usagesvc.SourceRoots{
		ClaudeProjects: t.TempDir(),
		CodexSessions:  codexSessions,
		CodexArchived:  t.TempDir(),
		OpenCodeData:   t.TempDir(),
	}
	watcher, err := usagepipeline.NewTranscriptWatcher(
		context.Background(), usagePipelineWatchRoots(roots),
	)
	if err != nil {
		t.Fatalf("create usage watcher: %v", err)
	}
	if err := watcher.Rebuild(context.Background(), []string{wirePath}); err != nil {
		t.Fatalf("rebuild usage watcher: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := watcher.Start(ctx)
	t.Cleanup(func() {
		cancel()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Error("usage watcher did not stop")
		}
	})

	if err := os.WriteFile(wirePath, []byte("{\"updated\":true}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	wantPath, err := filepath.EvalSymlinks(wirePath)
	if err != nil {
		t.Fatal(err)
	}
	select {
	case event := <-watcher.Events():
		if event.Path != wantPath {
			t.Fatalf("usage event path = %q, want %q", event.Path, wantPath)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Codex rollout write did not reach the usage watcher")
	}
}
