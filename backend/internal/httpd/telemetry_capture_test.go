package httpd

import (
	"context"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
)

// captureSink records local events emitted by HTTP telemetry tests.
type captureSink struct{ events []ports.TelemetryEvent }

func (s *captureSink) Emit(_ context.Context, ev ports.TelemetryEvent) {
	s.events = append(s.events, ev)
}

func (*captureSink) Close(context.Context) error { return nil }
