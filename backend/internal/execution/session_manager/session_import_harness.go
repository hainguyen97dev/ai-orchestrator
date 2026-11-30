package sessionmanager

import (
	"context"
	"path/filepath"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// importedHarnessHooks lets a harness add ownership and config-home handling
// without changing the shared restore flow. Each provider implements callbacks
// in session_import_<harness>.go and registers one map entry here. Config env
// values name ConfigDir unless configValue translates a provider home override.
type importedHarnessHooks struct {
	configEnvKey          string
	configValue           func(string) string
	ownedElsewhere        func(context.Context, domain.SessionRecord) bool
	adoptedOwnedElsewhere func(context.Context, domain.SessionRecord) bool
}

var importedHarnesses = map[domain.AgentHarness]importedHarnessHooks{

	domain.HarnessClaudeCode: {configEnvKey: "CLAUDE_CONFIG_DIR"},
	domain.HarnessCodex:      {configEnvKey: "CODEX_HOME"},
	domain.HarnessGemini:     {configEnvKey: "GEMINI_CLI_HOME", configValue: filepath.Dir},
	domain.HarnessOpenCode:   {configEnvKey: "OPENCODE_DATA_DIR"},
}

// writableTranscriptOwner also covers providers without a session registry.
// Node-based CLIs normally appear as their binary name or node in lsof output.
// This is best-effort evidence, not a substitute for provider writer locks.
var importedProcessNames = []string{"claude", "codex", "gemini", "node"}
