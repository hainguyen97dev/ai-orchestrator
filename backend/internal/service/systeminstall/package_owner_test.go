package systeminstall

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeFileAt(t *testing.T, path, body string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestUpdateAdvisoryMaintainsConfirmedOwnerMissingFromHarnessMethods(t *testing.T) {
	binary := writeFileAt(t, filepath.Join(t.TempDir(), "homebrew", "Cellar", "block-goose-cli", "1.48.0", "bin", "codex"), "")
	s := newTestService("darwin", "brew", "bash")
	s.verifier = harnessVerifierFunc(func(context.Context, Target) (VerifyResult, error) {
		return VerifyResult{ResolvedPath: binary, Output: "1.48.0"}, nil
	})
	s.ownsInstallation = func(_ context.Context, _ string, method, pkg string, cask bool) (bool, error) {
		return method == "homebrew" && pkg == "block-goose-cli" && !cask, nil
	}
	s.managedVersion = fixedManagedVersion("1.53.0", nil)
	s.officialVersion = func(context.Context, Target) (string, error) {
		t.Fatal("a package-owned binary was compared with the vendor channel")
		return "", nil
	}
	advisory, err := s.UpdateAdvisory(context.Background(), TargetCodex, false)
	if err != nil {
		t.Fatal(err)
	}
	if advisory.Status != UpdateStatusBehindLatest || advisory.Source != "homebrew" || advisory.MaintenanceMethod != "homebrew" {
		t.Fatalf("advisory = %+v", advisory)
	}
	plans, err := s.AgentPlans(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, plan := range plans {
		if plan.AgentID != string(TargetCodex) {
			continue
		}
		for _, method := range plan.Methods {
			if method.ID == "homebrew" {
				if !method.UpdateAvailable || method.UpdateCommand != "brew update; brew upgrade block-goose-cli" {
					t.Fatalf("Goose homebrew method = %+v", method)
				}
				return
			}
		}
		t.Fatalf("Goose methods %+v do not list the confirmed Homebrew owner", plan.Methods)
	}
	t.Fatal("Goose plan missing")
}

func TestUpdateAdvisoryIgnoresDerivedOwnerTheManagerDoesNotConfirm(t *testing.T) {
	binary := writeFileAt(t, filepath.Join(t.TempDir(), "homebrew", "Cellar", "block-goose-cli", "1.48.0", "bin", "codex"), "")
	s := newTestService("darwin", "brew", "bash")
	s.verifier = harnessVerifierFunc(func(context.Context, Target) (VerifyResult, error) {
		return VerifyResult{ResolvedPath: binary, Output: "1.48.0"}, nil
	})
	s.ownsInstallation = func(context.Context, string, string, string, bool) (bool, error) { return false, nil }
	s.managedVersion = fixedManagedVersion("1.53.0", nil)
	s.officialVersion = func(context.Context, Target) (string, error) { return "1.53.0", nil }
	advisory, err := s.UpdateAdvisory(context.Background(), TargetCodex, false)
	if err != nil {
		t.Fatal(err)
	}
	if advisory.MaintenanceMethod != "" || advisory.Source == "homebrew" {
		t.Fatalf("unconfirmed path claim became a maintenance method: %+v", advisory)
	}
	if _, ok := s.derivedOwnerFor(TargetCodex); ok {
		t.Fatal("unconfirmed owner was kept")
	}
}

// A listed formula matches a Cellar path by name alone; when the receipt names
// another tap, the release check and the upgrade must follow that tap.
func TestUpdateAdvisoryFollowsReceiptTapOverListedFormulaOfTheSameName(t *testing.T) {
	cellar := filepath.Join(t.TempDir(), "homebrew", "Cellar", "opencode", "1.18.34")
	binary := writeFileAt(t, filepath.Join(cellar, "bin", "opencode"), "")
	writeFileAt(t, filepath.Join(cellar, "INSTALL_RECEIPT.json"), `{"source":{"tap":"my-org/tools"}}`)
	s := newTestService("darwin", "brew", "bash", "npm")
	s.verifier = harnessVerifierFunc(func(context.Context, Target) (VerifyResult, error) {
		return VerifyResult{ResolvedPath: binary, Output: "1.18.34"}, nil
	})
	// Homebrew's own check is by Cellar name, so it confirms both taps.
	s.ownsInstallation = func(_ context.Context, _ string, method, pkg string, _ bool) (bool, error) {
		return method == "homebrew" && filepath.Base(pkg) == "opencode", nil
	}
	var queried []string
	s.managedVersion = func(_ context.Context, plan Plan) (string, error) {
		queried = append(queried, plan.Package)
		return "1.19.0", nil
	}
	advisory, err := s.UpdateAdvisory(context.Background(), TargetOpencode, false)
	if err != nil {
		t.Fatal(err)
	}
	if advisory.MaintenanceMethod != "homebrew" || len(queried) != 1 || queried[0] != "my-org/tools/opencode" {
		t.Fatalf("advisory = %+v, queried %v; want my-org/tools/opencode", advisory, queried)
	}
	owner, ok := s.derivedOwnerFor(TargetOpencode)
	if !ok || owner.pkg != "my-org/tools/opencode" {
		t.Fatalf("derived owner = %+v, %t", owner, ok)
	}
	plans, err := s.AgentPlans(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, plan := range plans {
		if plan.AgentID != string(TargetOpencode) {
			continue
		}
		for _, method := range plan.Methods {
			if method.ID == "homebrew" {
				if !strings.Contains(method.UpdateCommand, "brew upgrade my-org/tools/opencode") {
					t.Fatalf("OpenCode homebrew update = %q, want the receipt's tap", method.UpdateCommand)
				}
				return
			}
		}
		t.Fatalf("OpenCode methods %+v have no Homebrew method", plan.Methods)
	}
	t.Fatal("OpenCode plan missing")
}
