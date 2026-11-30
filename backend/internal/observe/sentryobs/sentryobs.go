// Package sentryobs preserves daemon error classification without exporting.
package sentryobs

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"runtime/debug"
	"strings"
	"time"

	sqlite3 "modernc.org/sqlite"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/telemetrymeta"
)

// Config is kept so existing callers compile; nothing is exported anywhere.
type Config struct {
	DSN, InstallID, Release, Environment string
	SampleRate                           float64
}

// Init is a no-op: remote error reporting was removed (L1 F-17).
func Init(Config) error { return nil }

// Enabled always reports false: there is no remote error reporting.
func Enabled() bool { return false }

// SetPolicyCheck is a no-op kept for existing callers.
func SetPolicyCheck(func(context.Context) bool) {}

// Flush is a no-op kept for existing callers.
func Flush(time.Duration) {}

// Drain is a no-op kept for existing callers.
func Drain(context.Context) error { return nil }

// CaptureError is a no-op: callers log or emit local telemetry themselves.
func CaptureError(context.Context, error, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}

// CaptureErrorAsync is a no-op: callers log or emit local telemetry themselves.
func CaptureErrorAsync(context.Context, error, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}

// CaptureBackground is a no-op: callers log or emit local telemetry themselves.
func CaptureBackground(context.Context, error, string, string, map[string]string) {}

// CapturePanic is a no-op: RecoverBackground and the HTTP recoverer still log panics.
func CapturePanic(context.Context, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}

// RecoverBackground logs a background goroutine panic with its stack and
// re-panics, so the daemon still crashes as before.
func RecoverBackground() {
	rec := recover()
	if rec == nil {
		return
	}
	log.Printf("daemon background panic: %v\n%s", rec, debug.Stack())
	panic(rec)
}

// InstallInErrorSample reports whether an install falls in the 10% error sample.
func InstallInErrorSample(id string) bool {
	if id == "" {
		return false
	}
	sum := sha256.Sum256([]byte(id))
	return binary.BigEndian.Uint32(sum[:4])%10 == 0
}

// ShouldCaptureStatus reports whether an HTTP status counts as a server fault.
func ShouldCaptureStatus(status int) bool {
	return status >= http.StatusInternalServerError && status != http.StatusServiceUnavailable
}

// Area classifies an error into a coarse failure area (git, agent, db, network).
func Area(err error, code string) string {
	switch {
	case code == "WORKSPACE_GIT_READ_FAILED":
		return "git"
	case strings.HasPrefix(code, "AGENT_AUTH_"), strings.HasPrefix(code, "RUNTIME_"), strings.HasPrefix(code, "SPAWN_"):
		return "agent"
	}
	var sqliteErr *sqlite3.Error
	if errors.As(err, &sqliteErr) {
		return "db"
	}
	var opErr *net.OpError
	var dnsErr *net.DNSError
	var urlErr *url.Error
	if errors.As(err, &opErr) || errors.As(err, &dnsErr) || errors.As(err, &urlErr) {
		return "network"
	}
	return ""
}

type repeatError struct{ err error }

func (e *repeatError) Error() string { return e.err.Error() }
func (e *repeatError) Unwrap() error { return e.err }

// Repeat marks err as a repeat of an already-reported failure.
func Repeat(err error) error {
	if err == nil {
		return nil
	}
	return &repeatError{err: err}
}

// IsRepeat reports whether err was marked with Repeat.
func IsRepeat(err error) bool {
	var repeat *repeatError
	return errors.As(err, &repeat)
}
