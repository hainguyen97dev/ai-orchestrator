package modelcatalog

import (
	"context"
	"sort"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/sharedkernel/ports"
)

// browseProviderCredentials reports credential presence for configured harnesses.
var browseProviderCredentials = map[string]func(workingDir string, env map[string]string) []string{}

func markConfiguredProviders(_ context.Context, catalog *ports.AgentModelCatalog, request ports.AgentModelDiscoveryRequest) {
	check := browseProviderCredentials[request.AgentID]
	if check == nil {
		return
	}
	configured := uniqueProviders(append(catalog.ConfiguredProviders, check(request.WorkingDir, request.Env)...))
	sort.Strings(configured)
	catalog.ConfiguredProviders = configured
}

func uniqueProviders(providers []string) []string {
	if len(providers) == 0 {
		return providers
	}
	seen := make(map[string]bool, len(providers))
	out := providers[:0]
	for _, provider := range providers {
		if !seen[provider] {
			seen[provider] = true
			out = append(out, provider)
		}
	}
	return out
}
