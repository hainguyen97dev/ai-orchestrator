package agentauth

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/provider/providerkeys"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

func TestEverySupportedHarnessHasAccountSetupMethod(t *testing.T) {
	for _, harness := range domain.AllHarnesses {
		if methods := loginMethods(string(harness)); len(methods) == 0 {
			t.Errorf("%s has no Account setup method", harness)
		}
	}
}

func TestEnvironmentMethodIsHarnessSpecific(t *testing.T) {
	if name, ok := environmentMethod("claude-code", "env_ANTHROPIC_API_KEY"); !ok || name != "ANTHROPIC_API_KEY" {
		t.Fatalf("Claude Code environment method = %q, %t; want ANTHROPIC_API_KEY", name, ok)
	}
	if _, ok := environmentMethod("codex", "env_ANTHROPIC_API_KEY"); ok {
		t.Fatal("offered Claude's provider key to Codex")
	}
	if _, ok := environmentMethod("unknown", "env_ANTHROPIC_API_KEY"); ok {
		t.Fatal("unknown harness accepted a provider key")
	}
}

func TestEnvironmentLoginPersistsWithoutStartingCLI(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("ANTHROPIC_API_KEY", "")
	svc := NewWithAgentResolver(foundExecutable("claude"), nil, nil, dir)
	login, err := svc.StartLogin(t.Context(), "claude-code", "env_ANTHROPIC_API_KEY", "test-secret")
	if err != nil || login.Status != "succeeded" {
		t.Fatalf("StartLogin = %+v, %v", login, err)
	}
	keys, err := providerkeys.Load(dir)
	if err != nil || keys["ANTHROPIC_API_KEY"] != "test-secret" || os.Getenv("ANTHROPIC_API_KEY") != "test-secret" {
		t.Fatalf("saved key missing: %v, %v", keys, err)
	}
	if _, err := svc.StartLogin(t.Context(), "claude-code", "env_FAKE_API_KEY", "test-secret"); err == nil {
		t.Fatal("accepted unreviewed environment variable")
	}
	if _, err := svc.StartLogin(t.Context(), "claude-code", "env_ANTHROPIC_API_KEY", "line\nbreak"); err == nil {
		t.Fatal("accepted multiline credential")
	}
}

func TestEnvironmentLoginReportsDevicePublicationFailure(t *testing.T) {
	stubDeviceEnvironment(t)
	previous := publishProviderKey
	publishProviderKey = func(context.Context, string, string, string) error { return errors.New("device unavailable") }
	t.Cleanup(func() { publishProviderKey = previous })
	dir := t.TempDir()
	svc := NewWithAgentResolver(foundExecutable("claude"), nil, nil, dir)
	if _, err := svc.StartLoginWithOptions(t.Context(), "claude-code", "env_ANTHROPIC_API_KEY", "test-secret", LoginOptions{Device: new(true)}); err == nil {
		t.Fatal("reported success without publishing to the device environment")
	}
	keys, err := providerkeys.Load(dir)
	if err != nil || len(keys) != 0 {
		t.Fatalf("AO stored a key after device publication failed: %v, %v", keys, err)
	}
}
