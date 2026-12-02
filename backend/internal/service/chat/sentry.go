package chat

import (
	"context"
	"errors"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
	sentryobs "github.com/hainguyen97dev/ai-orchestrator/backend/platform/observability"
)

// captureChatFault reports a Chat failure that never reaches an HTTP response
// (turn dispatch, event projection, provider errors, hibernation wake) to
// Sentry. Signed-out agents, usage limits and canceled work are expected and stay out.
func captureChatFault(ctx context.Context, err error, harness domain.AgentHarness, operation, reason string) {
	if err == nil || errors.Is(err, context.Canceled) || errors.Is(err, ports.ErrAgentAuthRequired) || errors.Is(err, ports.ErrChatAuthRequired) ||
		domain.ParseConversationUsageLimit(err.Error(), nil) != nil {
		return
	}
	extra := map[string]string{"agent": string(harness)}
	if reason != "" {
		extra["reason"] = reason
	}
	sentryobs.CaptureBackground(context.WithoutCancel(ctx), err, "chat", operation, extra)
}
