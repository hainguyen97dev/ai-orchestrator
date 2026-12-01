package usage

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// Break caught: a usage source row left behind by a removed harness (P3b wave
// 4b dropped its parser and source kind) must not be parsed, advance its
// cursor, or enter a retry loop, and it must not keep a finalizing binding
// from settling. The source is closed as an unsupported format instead.
func TestIngestorSettlesRemovedHarnessSourceKind(t *testing.T) {
	ctx := context.Background()
	dataDir := t.TempDir()
	store, source, path, now := seedCodexIngestionSource(t, dataDir)
	content := `{"type":"session_meta","payload":{"model_provider":"openai"}}` + "\n" +
		`{"type":"turn_context","payload":{"model":"gpt-test"}}` + "\n" +
		string(codexTokenLine("2026-07-28T10:00:00Z", 100, 60, 0, 20, 5)) + "\n"
	mustNoError(t, os.WriteFile(path, []byte(content), 0o600))

	db, err := sql.Open("sqlite", "file:"+filepath.Join(dataDir, "ao.db"))
	mustNoError(t, err)
	defer func() { _ = db.Close() }()
	_, err = db.ExecContext(ctx, `
UPDATE usage_sources
SET kind = 'kimi_wire'
WHERE id = ?`, source.ID)
	mustNoError(t, err, "rewrite source kind")
	if _, err := store.UpdateUsageBindingState(ctx, source.BindingID, domain.UsageBindingFinalizing, "", now); err != nil {
		t.Fatalf("finalize binding: %v", err)
	}

	ingestor := NewIngestor(store, IngestorConfig{Clock: func() time.Time { return now }})
	if _, err := ingestor.Ingest(ctx, source.ID); err != nil {
		t.Fatalf("Ingest: %v", err)
	}

	persisted, ok, err := store.GetUsageSourceForIngestion(ctx, source.ID)
	mustNoError(t, err)
	if !ok {
		t.Fatal("source disappeared")
	}
	if persisted.Source.ByteOffset != 0 || persisted.Source.FailureCount != 0 || persisted.Source.NextRetryAt != nil ||
		persisted.Source.State != domain.UsageSourceComplete ||
		persisted.Source.LastErrorCode != domain.UsageErrorUnsupportedSourceFormat {
		t.Fatalf("removed-kind source = %+v, want closed as unsupported without reading", persisted.Source)
	}
	sessionID := sourceSessionID(t, store, source.ID)
	aggregates, err := store.ListUsageModelAggregates(ctx, sessionID)
	mustNoError(t, err)
	if len(aggregates) != 0 {
		t.Fatalf("removed-kind source produced usage: %+v", aggregates)
	}
	bindings, err := store.ListUsageBindingsForSession(ctx, sessionID)
	mustNoError(t, err)
	if len(bindings) != 1 || bindings[0].State == domain.UsageBindingFinalizing {
		t.Fatalf("bindings = %+v, want the finalizing binding settled", bindings)
	}
}
