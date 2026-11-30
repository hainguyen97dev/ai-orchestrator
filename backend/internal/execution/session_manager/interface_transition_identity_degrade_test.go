package sessionmanager

import (
	"context"
	"errors"
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// TestInterfaceTransitionHermesWithDeclaredPairKeepsStrictHandoff pins the
// fork-patched hermes (identity chain present): the handoff resumes the native
// conversation as before and records no degradation.
func TestInterfaceTransitionHermesWithDeclaredPairKeepsStrictHandoff(t *testing.T) {
	manager, store, _, chat, _ := newTransitionManager(t, domain.SessionModeTUI)
	useFastInterfaceTransitionTimings(manager)
	rec := store.sessions["session-1"]
	rec.Harness = domain.HarnessCodex
	store.sessions["session-1"] = rec

	transition, err := manager.StartInterfaceTransition(context.Background(), "session-1",
		domain.SessionModeChat, domain.SessionInterfaceTransitionDrain, domain.SessionInterfaceTransitionHistoryStrict)
	if err != nil {
		t.Fatal(err)
	}
	settled := awaitTransition(t, store, transition.ID)
	if settled.Phase != domain.SessionInterfaceTransitionCompleted {
		t.Fatalf("phase = %s, code = %s, error = %s", settled.Phase, settled.ErrorCode, settled.ErrorDetail)
	}
	if settled.DegradedKind != "" {
		t.Fatalf("degradedKind = %q, want empty for a declared identity pair", settled.DegradedKind)
	}
	if settled.NativeConversationID != "native-1" || chat.start.ProviderConversationID != "native-1" {
		t.Fatalf("declared-pair handoff changed: transition=%q target=%q",
			settled.NativeConversationID, chat.start.ProviderConversationID)
	}
	if messages := store.messages[transition.ID]; len(messages) != 0 {
		t.Fatalf("strict handoff delivered %d marker messages, want none", len(messages))
	}
}

// hermesDegradedTransitionAgent models the upstream-hermes adapter: no declared
// identity pair, but it can resolve the recorded native conversation's terminal
// resume identity — found only when resumeFound is set.

// TestInterfaceTransitionNonHermesChatToTUIStillRequiresHandoffCapability keeps
// the degrade scoped to hermes: another harness without a declared identity
// pair still fails closed.
func TestInterfaceTransitionNonHermesChatToTUIStillRequiresHandoffCapability(t *testing.T) {
	manager, store, runtime, chat, _ := newTransitionManager(t, domain.SessionModeChat)
	manager.agents = singleAgent{agent: fakeAgent{}}

	_, err := manager.StartInterfaceTransition(context.Background(), "session-1",
		domain.SessionModeTUI, domain.SessionInterfaceTransitionDrain, domain.SessionInterfaceTransitionHistoryStrict)
	if !errors.Is(err, ErrInterfaceHandoffUnsupported) {
		t.Fatalf("error = %v, want ErrInterfaceHandoffUnsupported", err)
	}
	if len(store.transitions) != 0 || runtime.created != 0 || len(chat.relayMessages) != 0 {
		t.Fatal("unsupported Chat→TUI handoff mutated session or controllers")
	}
}
