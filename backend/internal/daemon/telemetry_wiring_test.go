package daemon

import (
	"log/slog"
	"testing"
	"time"

	telemetryadapter "github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/telemetry"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/config"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
	"github.com/hainguyen97dev/ai-orchestrator/backend/platform/persistence/sqlite/sqlitetest"
)

func TestNewTelemetrySinkDisabled(t *testing.T) {
	sink := newTelemetrySink(config.Config{}, nil, slog.Default())
	if _, ok := sink.(telemetryadapter.NoopSink); !ok {
		t.Fatalf("sink type = %T, want telemetry.NoopSink", sink)
	}
}

func TestNewTelemetrySinkWritesLocalOnly(t *testing.T) {
	store := sqlitetest.MustOpen(t)
	sink := newTelemetrySink(config.Config{Telemetry: config.TelemetryConfig{Events: true}}, store, slog.Default())
	local, ok := sink.(*telemetryadapter.LocalSQLiteSink)
	if !ok {
		t.Fatalf("sink type = %T, want *telemetry.LocalSQLiteSink", sink)
	}
	sink.Emit(t.Context(), ports.TelemetryEvent{Name: "local-only-test", Source: "test", OccurredAt: time.Now().UTC(), Level: ports.TelemetryLevelInfo})
	if err := local.Close(t.Context()); err != nil {
		t.Fatal(err)
	}
	rows, err := store.ListTelemetryEventsSince(t.Context(), time.Time{}, 10)
	if err != nil || len(rows) != 1 || rows[0].Name != "local-only-test" {
		t.Fatalf("local telemetry rows = %+v, err = %v", rows, err)
	}
}
