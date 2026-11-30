package daemon

import (
	"testing"
	"time"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
	"github.com/hainguyen97dev/ai-orchestrator/backend/platform/persistence/sqlite/sqlitetest"
)

func TestUsageIsNotRecordedWithoutRemoteFlusher(t *testing.T) {
	store := sqlitetest.MustOpen(t)
	now := time.Now().UTC()
	if err := store.UpsertProject(t.Context(), domain.ProjectRecord{ID: "project", Path: t.TempDir(), RegisteredAt: now}); err != nil {
		t.Fatal(err)
	}
	session, err := store.CreateSession(t.Context(), domain.SessionRecord{
		ProjectID: "project", Kind: domain.KindWorker, Harness: domain.HarnessClaudeCode,
		Activity: domain.Activity{State: domain.ActivityActive, LastActivityAt: now}, CreatedAt: now, UpdatedAt: now,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.RecordUsageHumanSend(t.Context(), session.ID, false); err != nil {
		t.Fatal(err)
	}
	batches, err := store.DrainUsageMessages(t.Context(), 10, false, "test-install")
	if err != nil {
		t.Fatal(err)
	}
	if len(batches) != 0 {
		t.Fatalf("usage batches = %+v, want no recorded usage while remote telemetry is off", batches)
	}
}
