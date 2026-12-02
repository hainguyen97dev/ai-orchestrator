package sentryobs

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"testing"
)

type testError string

func (e testError) Error() string { return string(e) }

func TestShouldCaptureStatus(t *testing.T) {
	for status, want := range map[int]bool{200: false, 404: false, 500: true, 502: true, 503: false, 504: true} {
		if got := ShouldCaptureStatus(status); got != want {
			t.Fatalf("ShouldCaptureStatus(%d) = %v, want %v", status, got, want)
		}
	}
}

func TestInstallErrorSampleIsOneInTenByInstallID(t *testing.T) {
	if !InstallInErrorSample("ins_sampled_5") || InstallInErrorSample("ins_unsampled_0") || InstallInErrorSample("") {
		t.Fatal("install sample does not match sha256(install_id) % 10 == 0")
	}
	count := 0
	for i := range 10_000 {
		if InstallInErrorSample(fmt.Sprintf("ins_%d", i)) {
			count++
		}
	}
	if count < 900 || count > 1100 {
		t.Fatalf("%d of 10000 installs sampled, want about 1000", count)
	}
}

func TestAreaRequiresErrorEvidence(t *testing.T) {
	cases := []struct {
		err        error
		code, want string
	}{
		{testError("project private"), "", ""},
		{testError("git failure"), "WORKSPACE_GIT_READ_FAILED", "git"},
		{testError("agent failure"), "SPAWN_CREATE_FAILED", "agent"},
		{&net.OpError{Op: "dial", Net: "tcp", Err: errors.New("connection refused")}, "", "network"},
		{&net.DNSError{Err: "no such host", Name: "private"}, "", "network"},
		{&url.Error{Op: "Get", URL: "https://private.test", Err: errors.New("connection refused")}, "", "network"},
	}
	for _, tc := range cases {
		if got := Area(tc.err, tc.code); got != tc.want {
			t.Fatalf("Area(%q, %q) = %q, want %q", tc.err, tc.code, got, tc.want)
		}
	}
}

func TestFaultCodesAndServerTimeoutClassification(t *testing.T) {
	for _, code := range []string{"SPAWN_TIMEOUT", "CHAT_RESUME_FAILED", "GIT_INIT_FAILED", "COMPUTER_USE_DAEMON_START_FAILED"} {
		if !IsFaultCode(code) {
			t.Fatalf("fault code %s not registered", code)
		}
	}
	for _, code := range []string{"WORKSPACE_PROVISION_FAILED", "WORKSPACE_CLEANUP_FAILED", "SESSION_NOT_FOUND", "SERVICE_UNAVAILABLE"} {
		if IsFaultCode(code) {
			t.Fatalf("expected state %s registered as a fault", code)
		}
	}
	if !IsServerTimeout(http.StatusServiceUnavailable, fmt.Errorf("git: %w", context.DeadlineExceeded)) ||
		IsServerTimeout(http.StatusServiceUnavailable, errors.New("database is locked")) ||
		IsServerTimeout(http.StatusInternalServerError, context.DeadlineExceeded) {
		t.Fatal("IsServerTimeout misclassified")
	}
}
