// Package activitydispatch is the single source of truth mapping the agent
// token in `ao hooks <agent> <event>` onto the function that interprets that
// agent's hook callbacks as an AO activity state.
package activitydispatch

import (
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/claudecode"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/codex"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/fake"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/gemini"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/opencode"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/adapters/agent/opencodev2"
	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/domain"
)

// DeriveFunc maps a native agent hook event and its raw stdin payload onto an AO
// activity state. ok=false means the event carries no activity signal.
type DeriveFunc func(event string, payload []byte) (domain.ActivityState, bool)

// Derivers maps the agent token in `ao hooks <agent> <event>` to its deriver.
var Derivers = map[string]DeriveFunc{
	"claude-code": claudecode.DeriveActivityState,
	"codex":       codex.DeriveActivityState,
	"gemini":      gemini.DeriveActivityState,
	"opencode":    opencode.DeriveActivityState,
	"opencode-v2": opencodev2.DeriveActivityState,
	"fake":        fake.DeriveActivityState,
}

// SignalCoverage describes how much of a harness lifecycle AO can observe.
type SignalCoverage uint8

// Signal coverage levels.
const (
	SignalCoverageNone SignalCoverage = iota
	SignalCoveragePartial
	SignalCoverageComplete
)

// CoverageForHarness returns the activity-signal coverage for a selectable harness.
func CoverageForHarness(h domain.AgentHarness) SignalCoverage {
	if _, ok := Derivers[string(h)]; ok {
		return SignalCoverageComplete
	}
	return SignalCoverageNone
}

// Derive looks up the deriver for an agent token and applies it. ok=false when
// the token has no registered deriver or the event carries no activity signal.
func Derive(agent, event string, payload []byte) (domain.ActivityState, bool) {
	derive, ok := Derivers[agent]
	if !ok {
		return "", false
	}
	return derive(event, payload)
}

// SupportsHarness reports whether a harness has any activity callback pipeline.
func SupportsHarness(h domain.AgentHarness) bool { return CoverageForHarness(h) != SignalCoverageNone }

// FullySupportsHarness reports whether a harness has complete activity signal coverage.
func FullySupportsHarness(h domain.AgentHarness) bool {
	return CoverageForHarness(h) == SignalCoverageComplete
}
