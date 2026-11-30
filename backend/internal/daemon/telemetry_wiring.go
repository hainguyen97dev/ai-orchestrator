package daemon

import (
	"context"
	"log/slog"
	"time"

	telemetryadapter "github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/telemetry"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/config"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
	"github.com/hainguyen97dev/ai-orchestrator/backend/platform/persistence/sqlite"
)

func newTelemetrySink(cfg config.Config, store *sqlite.Store, log *slog.Logger) ports.EventSink {
	if !cfg.Telemetry.Events {
		return telemetryadapter.NoopSink{}
	}
	return telemetryadapter.NewLocalSQLiteSink(store, log, cfg.Telemetry.LocalRetention)
}

const writeLockHeldEvent = "ao.daemon.write_lock_held"

func recordSlowWriteLocks(store *sqlite.Store, sink ports.EventSink) {
	store.SetWriteLockObserver(func(caller string, held time.Duration) {
		sink.Emit(context.Background(), ports.TelemetryEvent{
			Name:       writeLockHeldEvent,
			Source:     "daemon",
			OccurredAt: time.Now().UTC(),
			Level:      ports.TelemetryLevelWarn,
			Payload:    map[string]any{"caller": caller, "duration_ms": held.Milliseconds()},
		})
	})
}
