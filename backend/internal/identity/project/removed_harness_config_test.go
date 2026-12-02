package project_test

import (
	"context"
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/identity/project"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
	"github.com/hainguyen97dev/ai-orchestrator/backend/platform/persistence/sqlite/sqlitetest"
)

func TestRemovedHarnessProjectConfigDoesNotBreakProjectReads(t *testing.T) {
	ctx := context.Background()
	store, err := sqlitetest.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	manager := project.NewWithDeps(project.Deps{Store: store})

	for _, id := range []string{"definitely-not-a-harness", "cursor", "opencode", "opencode-v2"} {
		t.Run(id, func(t *testing.T) {
			path := t.TempDir()
			record := domain.ProjectRecord{
				ID: id, Path: path,
				Config: domain.ProjectConfig{Worker: domain.RoleOverride{Harness: domain.AgentHarness(id)}},
			}
			if err := store.UpsertProject(ctx, record); err != nil {
				t.Fatalf("seed project: %v", err)
			}
			got, err := manager.Get(ctx, domain.ProjectID(id))
			if err != nil || got.Project == nil {
				t.Fatalf("Get project = %#v, %v", got, err)
			}
			if got.Project.Agent != "claude-code" {
				t.Errorf("default project agent = %q, want claude-code", got.Project.Agent)
			}
			if got.Project.Config.Worker.Harness != domain.AgentHarness(id) {
				t.Errorf("stored worker harness = %q, want legacy value %q", got.Project.Config.Worker.Harness, id)
			}
			list, err := manager.List(ctx)
			if err != nil {
				t.Fatalf("List projects: %v", err)
			}
			found := false
			for _, entry := range list {
				if string(entry.ID) == id {
					found = true
					break
				}
			}
			if !found {
				t.Errorf("project %q missing from List", id)
			}
		})
	}
}
