# AI Orchestrator

> **A personal fork in active development.** This repository is forked from [Untrivial-ai/agent-orchestrator](https://github.com/Untrivial-ai/agent-orchestrator) and is being adapted for my own use. It is not an official release of the upstream project.

## Goal

Build a local-first desktop app for orchestrating AI-assisted software development, centered on business domains and project knowledge. The current direction is a **Domain-Driven AI Engineering Platform**: manage knowledge in an Obsidian-compatible vault, assemble the right context for each agent, and run workflows with explicit state that can recover after interruption.

This is a personal project. Features, UI, and configuration may change to fit my needs.

## Origin and status

- **Upstream:** [Untrivial-ai/agent-orchestrator](https://github.com/Untrivial-ai/agent-orchestrator)
- **Personal fork:** [hainguyen97dev/ai-orchestrator](https://github.com/hainguyen97dev/ai-orchestrator)
- **License:** Apache-2.0. See [LICENSE](LICENSE) and preserve the upstream copyright notices.
- The project is being restructured. See [fork direction and current status](docs/fork/README.md) before working on the code.

Fork-specific work focuses on the Go backend, Electron/React desktop app, and project documentation. Upstream changes may be incorporated when they fit; personal changes are not automatically intended for contribution upstream.

## Run from source

Requirements: Go 1.27.4+, Node.js 24+, npm 10+, Git, and the CLI for the coding agent you want to use. See the [development guide](docs/development.md) for setup details.

```bash
git clone https://github.com/hainguyen97dev/ai-orchestrator.git
cd ai-orchestrator
npm ci
cd frontend
npm ci
npm run dev
```

To run the backend or check available development commands:

```bash
cd backend
go run ./cmd/ao --help
go test ./...
```

## Sync with upstream

The `origin` remote points to the personal fork; `upstream` points to the original repository. Fetch and review upstream commits before choosing what to bring in:

```bash
git fetch upstream
git log --oneline HEAD..upstream/main
```

Review changes for conflicts with the fork's direction before rebasing or merging. Architecture, development rules, and product decisions are documented in [docs/fork/README.md](docs/fork/README.md) and [AGENTS.md](AGENTS.md).

## Documentation

- [Fork direction and development status](docs/fork/README.md)
- [Development guide](docs/development.md)
- [Architecture](docs/architecture.md)
- [CLI](docs/cli/README.md)
- [Documentation index](docs/README.md)

## Acknowledgements

This project started from [Agent Orchestrator](https://github.com/Untrivial-ai/agent-orchestrator). Thanks to its authors and contributors for building the original foundation. Upstream logos, images, and other assets remain the property of their respective owners.
