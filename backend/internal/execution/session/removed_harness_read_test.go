package session

import (
	"context"
	"testing"
	"time"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
	"github.com/hainguyen97dev/ai-orchestrator/backend/platform/persistence/sqlite/sqlitetest"
)

func TestListAndGetSessionsWithRemovedHarnesses(t *testing.T) {
	ctx := context.Background()
	store, err := sqlitetest.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	if err := store.UpsertProject(ctx, domain.ProjectRecord{ID: "legacy", Path: t.TempDir()}); err != nil {
		t.Fatal(err)
	}

	ids := map[domain.AgentHarness]domain.SessionID{}
	for i, harness := range []domain.AgentHarness{"aider", "kimi"} {
		rec, err := store.CreateSession(ctx, domain.SessionRecord{
			ID: domain.SessionID("legacy-" + string(harness)), ProjectID: "legacy",
			Kind: domain.KindWorker, Harness: harness, Mode: domain.SessionModeChat,
			CreatedAt: time.Now(), UpdatedAt: time.Now(),
		})
		if err != nil {
			t.Fatalf("create %s session: %v", harness, err)
		}
		ids[harness] = rec.ID
		if _, err := store.CreateConversation(ctx, "conversation-"+string(harness), domain.ConversationScopeSession, "legacy", rec.ID, time.Now().Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatalf("create %s conversation: %v", harness, err)
		}
	}

	svc := NewWithDeps(Deps{Store: store, DataDir: t.TempDir()})
	listed, err := svc.List(ctx, ListFilter{ProjectID: "legacy"})
	if err != nil {
		t.Fatalf("list legacy sessions: %v", err)
	}
	if len(listed) != 2 {
		t.Fatalf("listed %d sessions, want 2: %+v", len(listed), listed)
	}
	for _, harness := range []domain.AgentHarness{"aider", "kimi"} {
		got, err := svc.Get(ctx, ids[harness])
		if err != nil {
			t.Fatalf("get %s session: %v", harness, err)
		}
		if got.Harness != harness {
			t.Errorf("%s session harness = %q", harness, got.Harness)
		}
	}
}
