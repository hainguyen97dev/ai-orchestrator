package agentauth

import (
	"context"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/hainguyen97dev/ai-orchestrator/backend/internal/httpd/apierr"
)

// catalogKeyMethod is the login method for a key whose provider the user
// picks from the harness's own provider catalog.
const catalogKeyMethod = "provider_key"

// CatalogProvider is one provider from a harness's own catalog that AO can
// configure with a key alone. Providers that also need a region, account,
// or endpoint stay with the harness's native sign-in.
type CatalogProvider struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Env is the first environment variable the harness reads for the key.
	Env    string `json:"env,omitempty"`
	Models int    `json:"models"`
}

type catalogEntry struct {
	CatalogProvider
	models []string
}

// providerCatalog lists a harness's providers, from a catalog file the
// harness keeps on disk (path and read) or a table generated from its
// release (static), and saves a key in that harness's own credential store.
type providerCatalog struct {
	path   func() (string, error)
	read   func([]byte) ([]catalogEntry, error)
	static []CatalogProvider
	save   func(ctx context.Context, harness catalogHarness, providerID, key string) error
}

// catalogHarness is what a save needs to reach the installed harness.
type catalogHarness struct {
	binary  string
	workDir string
	command func(context.Context, string, ...string) *exec.Cmd
}

var providerCatalogs = map[string]providerCatalog{}

const maxCatalogBytes = 64 << 20

type catalogCacheEntry struct {
	modTime time.Time
	size    int64
	entries []catalogEntry
}

var (
	catalogCacheMu sync.Mutex
	catalogCache   = map[string]catalogCacheEntry{}
)

// catalogProviders returns agentID's key-only providers sorted by name, or
// ok=false when the harness has no readable catalog on this machine.
func catalogProviders(agentID string) ([]catalogEntry, bool) {
	catalog, ok := providerCatalogs[agentID]
	if !ok {
		return nil, false
	}
	if catalog.static != nil {
		entries := make([]catalogEntry, len(catalog.static))
		for i, provider := range catalog.static {
			entries[i] = catalogEntry{CatalogProvider: provider}
		}
		return entries, len(entries) > 0
	}
	path, err := catalog.path()
	if err != nil {
		return nil, false
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxCatalogBytes {
		return nil, false
	}
	catalogCacheMu.Lock()
	defer catalogCacheMu.Unlock()
	if cached, ok := catalogCache[path]; ok && cached.modTime.Equal(info.ModTime()) && cached.size == info.Size() {
		return cached.entries, len(cached.entries) > 0
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, false
	}
	data, err := io.ReadAll(io.LimitReader(file, maxCatalogBytes+1))
	_ = file.Close()
	if err != nil || len(data) > maxCatalogBytes {
		return nil, false
	}
	entries, err := catalog.read(data)
	if err != nil {
		return nil, false
	}
	sort.Slice(entries, func(i, j int) bool {
		return strings.ToLower(entries[i].Name) < strings.ToLower(entries[j].Name)
	})
	catalogCache[path] = catalogCacheEntry{modTime: info.ModTime(), size: info.Size(), entries: entries}
	return entries, len(entries) > 0
}

// CatalogProviders lists the key-only providers in agentID's own catalog.
func (s *Service) CatalogProviders(_ context.Context, agentID string) ([]CatalogProvider, error) {
	if _, ok := planByAgentID[agentID]; !ok {
		return nil, apierr.Invalid("AGENT_AUTH_TARGET_UNKNOWN", "Unknown agent authentication target.", nil)
	}
	entries, ok := catalogProviders(agentID)
	if !ok {
		return nil, apierr.NotFound("AGENT_AUTH_CATALOG_UNAVAILABLE", "This harness has no provider catalog on this device. Run it once, or use its native sign-in.")
	}
	out := make([]CatalogProvider, len(entries))
	for i, entry := range entries {
		out[i] = entry.CatalogProvider
	}
	return out, nil
}

// CatalogModels lists the model IDs agentID's catalog offers for providerID.
func (s *Service) CatalogModels(_ context.Context, agentID, providerID string) ([]string, error) {
	entry, err := catalogProvider(agentID, providerID)
	if err != nil {
		return nil, err
	}
	return append([]string(nil), entry.models...), nil
}

func catalogProvider(agentID, providerID string) (catalogEntry, error) {
	entries, ok := catalogProviders(agentID)
	if !ok {
		return catalogEntry{}, apierr.NotFound("AGENT_AUTH_CATALOG_UNAVAILABLE", "This harness has no provider catalog on this device.")
	}
	for _, entry := range entries {
		if entry.ID == providerID {
			return entry, nil
		}
	}
	return catalogEntry{}, apierr.Invalid("AGENT_AUTH_PROVIDER_UNKNOWN", "Choose a provider from this harness's catalog.", nil)
}

// saveCatalogKey writes key for providerID to the harness's own store. The
// caller holds the harness's login reservation.
func (s *Service) saveCatalogKey(ctx context.Context, plan Plan, providerID, key string) error {
	agentID := plan.AgentID
	if _, err := catalogProvider(agentID, providerID); err != nil {
		return err
	}
	harness := catalogHarness{command: s.commandContext}
	if len(plan.command) > 0 {
		harness.binary = plan.command[0]
	}
	if s.dataDir != "" {
		// A neutral directory, so a harness that reads .env files from its
		// working directory never picks up a project's.
		harness.workDir = filepath.Join(s.dataDir, authWorkspaceRootName, "ui-"+agentID)
		if err := os.MkdirAll(harness.workDir, 0o700); err != nil {
			return apierr.Unavailable("AGENT_AUTH_WORKSPACE_UNAVAILABLE", "The login workspace could not be prepared.")
		}
	}
	return providerCatalogs[agentID].save(ctx, harness, providerID, key)
}
