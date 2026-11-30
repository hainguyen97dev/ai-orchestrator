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

type Config struct {
	DSN, InstallID, Release, Environment string
	SampleRate                           float64
}

func Init(Config) error                         { return nil }
func Enabled() bool                             { return false }
func SetPolicyCheck(func(context.Context) bool) {}
func Flush(time.Duration)                       {}
func Drain(context.Context) error               { return nil }
func CaptureError(context.Context, error, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}
func CaptureErrorAsync(context.Context, error, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}
func CaptureBackground(context.Context, error, string, string, map[string]string) {}
func CapturePanic(context.Context, map[string]string, string, telemetrymeta.SafeRoute, telemetrymeta.FailureSite) {
}

func RecoverBackground() {
	rec := recover()
	if rec == nil {
		return
	}
	log.Printf("daemon background panic: %v\n%s", rec, debug.Stack())
	panic(rec)
}

func InstallInErrorSample(id string) bool {
	if id == "" {
		return false
	}
	sum := sha256.Sum256([]byte(id))
	return binary.BigEndian.Uint32(sum[:4])%10 == 0
}

func ShouldCaptureStatus(status int) bool {
	return status >= http.StatusInternalServerError && status != http.StatusServiceUnavailable
}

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
func Repeat(err error) error {
	if err == nil {
		return nil
	}
	return &repeatError{err: err}
}
func IsRepeat(err error) bool {
	var repeat *repeatError
	return errors.As(err, &repeat)
}
