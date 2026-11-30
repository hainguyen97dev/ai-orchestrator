package sessionimport

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// L1 F-16 removed every importer except Claude Code, Codex, Conductor and
// Gemini. A scan with the default roots must not read a removed source's
// directory, even when it holds a well-formed history.
func TestScanIgnoresRemovedSourceDirectories(t *testing.T) {
	home, project := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	for _, name := range []string{"KIMI_CODE_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "PI_CODING_AGENT_DIR", "QWEN_HOME"} {
		t.Setenv(name, "")
	}
	writeRemovedKimiHistory(t, filepath.Join(home, ".kimi-code"), project)
	st := &importStore{projects: []domain.ProjectRecord{{ID: "repo", Path: project}}}
	preview, err := New(st, "", chatSupported).Scan(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(preview.Candidates) != 0 {
		t.Fatalf("scan offered a removed source's chat: %+v", preview.Candidates)
	}
}

// writeRemovedKimiHistory writes a well-formed Kimi Code 2.3 session, the shape
// the removed importer used to accept.
func writeRemovedKimiHistory(t *testing.T, root, project string) {
	t.Helper()
	const id = "session_11111111-2222-3333-4444-555555555555"
	base := filepath.Join(root, "sessions", "wd_repo_abc123def456", id)
	state, err := json.Marshal(map[string]any{
		"id": id, "version": 2, "cwd": project, "updatedAt": time.Now().UnixMilli(),
		"agents": map[string]any{"main": map[string]any{"homedir": filepath.Join(base, "agents", "main"), "type": "main"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	normalized := strings.TrimRight(strings.ReplaceAll(project, `\\`, "/"), "/")
	sum := sha256.Sum256([]byte(normalized))
	name := strings.Trim(strings.ToLower(filepath.Base(normalized)), " -")
	binding, err := json.Marshal(map[string]string{"type": "runtime.set_binding", "agentId": "main", "runtimeId": "local", "workspaceId": fmt.Sprintf("wd_%s_%x", name, sum[:6])})
	if err != nil {
		t.Fatal(err)
	}
	wire := `{"type":"metadata","protocol_version":"1.5","created_at":1700000000000}` + "\n" + string(binding) + "\n" +
		`{"type":"context.append_message","agentId":"main","message":{"role":"user","content":[{"type":"text","text":"add a readme"}],"origin":{"kind":"user"},"id":"m1"},"time":1700000001000}` + "\n" +
		`{"type":"context.append_loop_event","agentId":"main","event":{"type":"content.part","turnId":0,"step":1,"part":{"type":"text","text":"Sure."}},"time":1700000002000}` + "\n"
	for path, body := range map[string]string{
		filepath.Join(base, "state.json"):                   string(state),
		filepath.Join(base, "agents", "main", "wire.jsonl"): wire,
	} {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

func TestHasImporterListsOnlyKeptSources(t *testing.T) {
	for harness, want := range map[domain.AgentHarness]bool{
		domain.HarnessClaudeCode: true, domain.HarnessCodex: true, domain.HarnessGemini: true, conductorSource: true,
		domain.HarnessKimi: false, domain.HarnessQwen: false, domain.HarnessOMP: false, domain.HarnessCrush: false,
	} {
		if got := HasImporter(harness); got != want {
			t.Errorf("HasImporter(%s) = %v, want %v", harness, got, want)
		}
	}
	if len(harnessImporters) != 4 {
		t.Errorf("harnessImporters has %d entries, want 4", len(harnessImporters))
	}
}

// Resuming a session imported from a removed source must not fail or panic when
// the archive is refreshed: there is no importer to re-read it.
func TestRefreshArchiveIgnoresRemovedSource(t *testing.T) {
	rec := domain.SessionRecord{ID: "s", Harness: domain.HarnessKimi}
	rec.Metadata.ImportSource = &domain.SessionImportSource{NativeID: "n", ConfigDir: t.TempDir()}
	if err := New(&importStore{}, "", chatSupported).RefreshArchive(t.Context(), rec); err != nil {
		t.Fatal(err)
	}
}
