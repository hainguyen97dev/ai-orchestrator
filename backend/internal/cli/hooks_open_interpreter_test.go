package cli

import (
	"net/http"
	"strings"
	"testing"
)

func TestOpenInterpreterNestedHooksCannotOverwriteRoot(t *testing.T) {
	t.Setenv("AO_SESSION_ID", "oi-7")
	cfg := setConfigEnv(t)
	srv, capture := activityServer(t, http.StatusOK, `{"ok":true}`)
	writeRunFileFor(t, cfg, srv)
	out, _, err := executeCLI(t, Deps{In: strings.NewReader(`{"session_id":"019f706d-1234-7123-8123-123456789abc","agent_id":"child"}`), ProcessAlive: func(int) bool { return true }}, "hooks", "open-interpreter", "session-start")
	if err != nil || out != "" || capture.hits != 0 {
		t.Fatalf("nested hook output=%q hits=%d error=%v", out, capture.hits, err)
	}
}
