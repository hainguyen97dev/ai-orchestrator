package agentauth

import (
	"strings"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/service/shellterm"
)

// plans is the code-reviewed authentication allowlist in stable Harness
// settings order. Commands must be added here, never supplied by clients.
// qwenAuthInput works with Qwen's default editor and its optional Vim mode.
// In NORMAL, i enters INSERT and Backspace is harmless on the empty prompt; in
// INSERT/default mode, Backspace removes the literal i before /auth is entered.

var plans = []Plan{
	loginMenuPlan("claude-code", "claude-login", nil, "Log in to Claude Code", []string{"claude", "auth", "login"}, "Choose Claude subscription, Anthropic Console, SSO, or setup token", "https://code.claude.com/docs/en/installation"),
	loginMenuPlan("codex", "codex-login", []string{"--use-default-credential-store"}, "Log in to Codex", []string{"codex", "login"}, "Choose ChatGPT, device code, API key, or access token", "https://github.com/openai/codex"),
	plan("opencode", ActionLogin, "Log in to OpenCode", []string{"opencode", "auth", "login"}, "Native provider chooser", "https://github.com/anomalyco/opencode"),
	plan("opencode-v2", ActionLogin, "Log in to OpenCode 2", []string{"opencode", "auth", "login"}, "Native provider chooser", "https://opencode.ai/v2/docs"),
	geminiSetupPlan(),
}

// geminiSetupPlan waits for Gemini's editor to render, types /auth, then waits
// for the command completion to prove the slash-command registry is loaded
// before pressing Enter. Gemini's --prompt-interactive flag (and submitting
// too early during startup) treats /auth as a model prompt instead.
func geminiSetupPlan() Plan {
	p := plan("gemini", ActionSetup, "Set up Gemini CLI", []string{"gemini"}, "Gemini opens its authentication picker automatically; if /auth remains in the editor, press Enter once command completion appears", "https://geminicli.com/docs/get-started/authentication/")
	p.initialInputReadyStates = []shellterm.InitialInputReadyState{
		{Text: "How would you like to authenticate for this project?", SkipInput: true},
		{
			Text:            "Type your message or @path/to/file",
			RawPrefix:       "/auth",
			SubmitReadyText: "Manage authentication",
		},
	}
	return p
}

func loginMenuPlan(agentID, launcher string, launcherArgs []string, title string, command []string, guidance, docs string) Plan {
	p := plan(agentID, ActionLogin, title, command, guidance, docs)
	p.launcher = launcher
	p.launcherArgs = launcherArgs
	return p
}

var planByAgentID = func() map[string]Plan {
	out := make(map[string]Plan, len(plans))
	for _, plan := range plans {
		out[plan.AgentID] = plan
	}
	return out
}()

func plan(agentID string, action Action, title string, command []string, guidance, docs string) Plan {
	logout := logoutCommand(agentID)
	return Plan{
		LogoutCommand:    strings.Join(logout, " "),
		logoutCommand:    logout,
		AgentID:          agentID,
		Action:           action,
		LaunchMode:       LaunchTerminal,
		DisplayCommand:   strings.Join(command, " "),
		Guidance:         guidance,
		DocumentationURL: docs,
		command:          command,
		title:            title,
	}
}

// nativeLogoutCommand completes a logout argv whose account scope lives in the
// harness's own state when the logout runs.
func nativeLogoutCommand(agentID string, command []string) []string {
	return command
}

// Only documented CLI subcommands belong here. An absent entry explicitly
// means unsupported; do not infer logout from login or delete credential files.
func logoutCommand(agentID string) []string {
	switch agentID {
	case "claude-code":
		return []string{"claude", "auth", "logout"}
	case "codex":
		return []string{"codex", "logout"}
	case "opencode", "opencode-v2":
		return []string{"opencode", "auth", "logout"}
	default:
		return nil
	}
}
