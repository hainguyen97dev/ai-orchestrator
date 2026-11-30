package reviewer

import (
	"testing"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
)

func TestNewResolverResolvesShippedReviewers(t *testing.T) {
	resolver, err := NewResolver()
	if err != nil {
		t.Fatalf("NewResolver: %v", err)
	}
	for _, h := range domain.AllReviewerHarnesses {
		if _, ok := resolver.Reviewer(h); !ok {
			t.Errorf("resolver missing reviewer %q", h)
		}
	}
	if _, ok := resolver.Reviewer("nope"); ok {
		t.Error("resolver returned an adapter for an unknown harness")
	}
	for _, removed := range []domain.ReviewerHarness{"continue", "goose", "vibe", "qwen"} {
		if _, ok := resolver.Reviewer(removed); ok {
			t.Errorf("resolver returned removed reviewer %q", removed)
		}
	}
}

type cachingReviewer struct {
	ports.Reviewer
	invalidated int
}

func (r *cachingReviewer) InvalidateBinaryResolution() { r.invalidated++ }

// Reviewers launch through worker plugins of their own; an install must clear
// their cached executable too, or new reviews keep running the old binary.
func TestResolverInvalidatesOneReviewersBinary(t *testing.T) {
	codex, claude := &cachingReviewer{}, &cachingReviewer{}
	resolver := &Resolver{reviewers: map[domain.ReviewerHarness]ports.Reviewer{
		domain.ReviewerCodex: codex, domain.ReviewerClaudeCode: claude,
	}}

	resolver.InvalidateBinaryResolution(domain.HarnessCodex)
	resolver.InvalidateBinaryResolution(domain.HarnessGemini)

	if codex.invalidated != 1 || claude.invalidated != 0 {
		t.Fatalf("invalidations codex=%d claude=%d, want 1 and 0", codex.invalidated, claude.invalidated)
	}
}

// Every reviewer built on a caching worker plugin forwards the invalidation.
func TestCachingReviewersForwardBinaryInvalidation(t *testing.T) {
	for _, harness := range []domain.ReviewerHarness{
		domain.ReviewerClaudeCode, domain.ReviewerCodex, domain.ReviewerCodex, domain.ReviewerCodex,
		domain.ReviewerCodex, domain.ReviewerOpenCode, domain.ReviewerCodex, domain.ReviewerOpenCodeV2,
	} {
		resolver, err := NewResolver()
		if err != nil {
			t.Fatal(err)
		}
		reviewer, _ := resolver.Reviewer(harness)
		if _, ok := reviewer.(ports.AgentBinaryResolutionInvalidator); !ok {
			t.Errorf("%s reviewer does not forward binary invalidation", harness)
		}
	}
}
