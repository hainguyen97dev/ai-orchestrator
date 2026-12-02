# P3b đợt 4: F-02 thu hẹp harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chỉ giữ 3 harness: Claude Code, Codex, Gemini (K5). Xoá 41 harness còn lại, rồi dời phần giữ lại vào `backend/integrations/{claude,codex,gemini}`.

**Architecture:** Chia 4 đợt, mỗi đợt một nhánh, một lần merge, CI xanh rồi mới sang đợt sau:

| Đợt | Nội dung |
|---|---|
| **4a** | Backend: xoá adapter, chat driver, provider trong `modelcatalog`, mục trong registry và các nhánh riêng của harness bị xoá. **Giữ `opencode` và `opencodev2` tạm thời**, vì e2e dùng shim `opencode` để kiểm đường chat ACP chung. |
| **4b** | Frontend: xoá nhánh riêng, icon, key i18n và test của harness bị xoá. |
| **4c** | Chuyển các test e2e dùng shim `opencode` sang shim Claude ACP (`claude-agent-acp`), rồi xoá `opencode`/`opencodev2`. |
| **4d** | Dời adapter và chat driver còn lại vào `backend/integrations/*` bằng `scripts/move-go-package.mjs` (chỉ dời, import-only). |

**Tech Stack:** Go, TypeScript/React, Vitest, GitNexus CLI.

**Spec:** `docs/superpowers/specs/2026-11-27-ddd-platform-restructure-design.md` (§L1, K5, §5.5 hàng P3b); 17 §3 và §4 hàng F-02; plan đợt 3 `2026-11-28-p3b-wave3-moves.md` (cách dời).

## Quyết định của chủ sản phẩm (2026-11-30)

- **Giữ:** Claude Code (`claude-code`), Codex (`codex`), Gemini (`gemini`). Importer giữ lại ở F-16 khớp với danh sách này; Conductor đọc qua Claude/Codex.
- **Xoá (41):** aider, amp, agy, auggie, autohand, cline, codewhale, command-code, continue, copilot, crush, cursor, deepseek-harness, devin, docker-agent, droid, fx, goose, grok, hermes, kilocode, kimchi, kimi, kiro, mastra-code, memcode, mimo-code, minimax-code, muse, omp, open-interpreter, openhands, pi, prime-agent, qwen, stakpak, tau, unreal-agent, vibe, cùng **opencode và opencodev2 ở đợt 4c**.
- **Hệ quả đã chấp nhận:** session đã import trước đây từ nguồn đã xoá (F-16 còn giữ đường resume) sẽ mất khả năng resume khi harness của nó bị xoá. Session vẫn phải liệt kê và mở xem được (xem Review Focus 1).

## Số đo (`main` `c17000b`, 2026-11-30)

**Backend:**
- `internal/adapters/agent`: 60 thư mục, trong đó 44 là harness và 16 là hạ tầng dùng chung.
  - Hạ tầng: `activitydispatch`, `activitystate`, `agentbase`, `authprobe`, `binaryutil`, `hooksjson`, `hookutil`, `importcopy`, `modelcatalog`, `nativeconfig`, `providerenv`, `registry`, `terminalui`, `fake`, `codewhalestore`, `cursorstore`.
  - `codewhalestore` và `cursorstore` đi theo harness của chúng.
  - Code harness (không tính test) khoảng 60k dòng, cộng thêm chat driver.
- `internal/adapters/chatdriver`: khoảng 25 driver riêng theo harness (`<x>acp`, `unrealagent`), cùng các package chung `acp`, `nativeacp`, `persistenthost`, `registry`, `backgroundtasks`, `citation`, `commanddetail`, `processenv`.
  - Gemini **không có** chat driver: `geminiacp` chỉ có `live_test.go`. Gemini chạy TUI.
  - Claude dùng `claudeacp`, Codex dùng `codexappserver`.
- `modelcatalog`: có file `<x>_providers.go` cho từng harness.
- `sharedkernel/domain/harness.go`:
  - các hằng số `Harness*`;
  - `AllHarnesses`, `IsKnown()`, `ChatOnly()` (`ChatOnly` chỉ dành cho Unreal và DockerAgent).
- Ngoài `internal/adapters/*` có 19 file không phải test dùng hằng số `domain.Harness*` của harness bị xoá, ví dụ:
  - `service/usage/collector.go`, `service/shellagent/classify.go`;
  - `execution/lifecycle/manager.go`, `session_manager/*`;
  - `service/chat/*`, `cli/hooks.go`;
  - `adapters/agent/activitydispatch`.
- Danh sách adapter đăng ký ở `adapters/agent/registry/registry.go` (`Constructors()`); chat driver ở `adapters/chatdriver/registry/registry.go`.

**Frontend:**
- Danh sách agent lấy từ API (`agentCatalog`), nên bỏ đăng ký ở backend thì UI tự mất lựa chọn.
- Nhánh riêng theo id thì còn nhiều: `cursor` có trong 53 file, `opencode` trong 40, `aider` trong 16, `kimi` trong 15.
- `renderer/assets/agents` có 74 file icon.

**e2e:**
- `backend/e2e/smoke_stub_test.go`, `chat_approval_restart_stub_test.go` và `chat_persistent_acp_host_test.go` dùng shim `opencode acp` để kiểm đường chat ACP chung.

## Global Constraints

- **Hành vi của Claude, Codex và Gemini không được đổi.** Test của 3 harness này pass mà không sửa giá trị mong đợi.
- **Không đổi bảng SQLite, không viết migration.** Dữ liệu cũ (session, conversation, `agent_native_sessions`, model đã chọn) có harness đã xoá vẫn nằm trong DB.
- **Không đổi route API.** Nếu OpenAPI có enum harness, chỉ được bớt giá trị; sinh lại bằng `npm run api`.
- **Chạy GitNexus trước khi xoá:** chạy `impact` upstream (`--repo ai-orchestrator`) cho từng `New` của adapter bị xoá trong registry (hoặc cho `registry.Constructors`). Ghi dependent và mức risk vào commit body.
- **Test:**
  - Chỉ xoá test riêng của harness bị xoá.
  - Test kiểm hành vi chung mà dùng harness bị xoá làm ví dụ thì chuyển sang Claude/Codex/Gemini, không xoá.
  - Không sửa giá trị mong đợi của test hành vi chung.
- **Format:** không reformat file không liên quan. File i18n chỉ được xoá đúng dòng.
- **Ngôn ngữ docs:** `docs/fork/*` và plan viết tiếng Việt.
- **Git:** không commit `go.work.sum`, commit không thêm dòng attribution. Mỗi đợt dùng nhánh `feat/p3b-w4<x>` và worktree `../aio-p3b4<x>`.

## Review Focus

1. **Session cũ của harness đã xoá.**
   - Viết test ở `execution/session` (hoặc tầng list/get của API): tạo trực tiếp trong store một session có `harness="aider"` và một session có `harness="kimi"` kèm conversation, rồi khẳng định:
     - list và get trả về chúng, không lỗi 500;
     - resume hoặc spawn với harness đó trả lỗi rõ ràng (4xx, có mã lỗi), không panic.
   - Frontend: session có `harness` lạ vẫn hiện được, dùng icon và nhãn mặc định. Viết test cho component hiển thị icon và nhãn agent.
2. **Spawn mới với harness đã xoá bị từ chối.** `IsKnown()` trả `false` cho `aider`. API spawn và `ao spawn --agent aider` trả lỗi validation như với id lạ hôm nay. Test hiện có của validation pass.
3. **Model và provider đã lưu.** Project hoặc config có `agent`/`model` trỏ tới harness đã xoá (ví dụ default agent của project là `cursor`) thì không làm hỏng việc mở project hay danh sách agent. Phải rơi về agent mặc định (`claude-code`) như khi gặp id lạ hôm nay. Viết test.
4. **Đường ACP chung vẫn được test.** Ở 4c, chuyển test shim smoke và approval sang Claude ACP, giữ nguyên số case và assert trong hai nhóm này. `chat_persistent_acp_host_test.go` là live test có binary thật và gate `AO_LIVE_*`: giữ hai Claude tương đương đã có, bỏ hai test OpenCode trùng lặp; cũng bỏ hai Cursor live test vì Cursor đã bị xoá ở 4a.
5. **Usage và shell classify:** `service/usage/collector.go` và `service/shellagent/classify.go` bỏ nhánh của harness đã xoá. Nhánh Claude, Codex và Gemini giữ nguyên kết quả, có test.

---

## Đợt 4a: Backend (nhánh `feat/p3b-w4a`)

**Files:**
- Xoá: `internal/adapters/agent/<x>/` cho mọi harness bị xoá (trừ opencode/opencodev2), cùng `codewhalestore` và `cursorstore`; `internal/adapters/chatdriver/<x>acp/`, `chatdriver/unrealagent` (nếu là `unrealchat`), `opencodeidentity` (để lại cho 4c); `modelcatalog/<x>_providers*.go` và `<x>_browse*.go` của harness bị xoá.
- Sửa: hai `registry.go`; `sharedkernel/domain/harness.go` (bỏ hằng số và mục trong `AllHarnesses`, bỏ `ChatOnly` nếu chỉ còn rỗng: khi đó `ChatOnly()` trả `false`); 19 file ngoài adapters; `cli` (help, doctor); `skill/skillassets` nếu có nhắc harness bị xoá; `specgen` nếu có enum.

- [ ] **Step 1.** Chạy GitNexus `impact` (xem Global Constraints). Lưu kết quả để ghi vào commit body.
- [ ] **Step 2.** Viết test Review Focus 1 (backend), 2 và 3. Chạy, ghi lại kết quả trước khi xoá:
  - test 1 và 3 phải pass ngay, vì chúng khoá hành vi hiện có;
  - test 2 phải fail, vì hôm nay `aider` vẫn là harness hợp lệ.
- [ ] **Step 3.** Xoá theo nhóm, mỗi nhóm build một lần (`go build ./...`):
  1. registry;
  2. thư mục adapter và chat driver;
  3. `modelcatalog`;
  4. hằng số domain;
  5. các file dùng hằng số (sửa từng lỗi compile, chỉ bỏ nhánh của harness bị xoá).
- [ ] **Step 4.** Grep `git grep -nE "Harness(Aider|Amp|Agy|...)" -- backend` phải ra 0. Viết đủ 39 tên trong regex; không tính opencode/opencodev2.
- [ ] **Step 5.** Chạy `npm run api` ở root. Path không được đổi; schema chỉ được bớt giá trị enum.
- [ ] **Step 6.** Chạy, theo thứ tự:
  - `gofmt -l .` (phải rỗng), `go vet ./...`;
  - `golangci-lint run --timeout 15m ./...` (chỉ được còn 2 lỗi `unconvert` ở `procmem/identity_darwin.go`);
  - `go test ./...`. Package đã biết là fail: `codex`, `claudecode`, `mimocode`, `modelcatalog`, `opencode`, `opencodev2`, `tmux`, `service/agent` (flake). `mimocode` sẽ không còn. Package khác fail thì chạy riêng; vẫn fail thì phải sửa.
  - Smoke: `go test -count=1 -run TestSmokeProjectSessionWorktreeDiff ./e2e/`.
- [ ] **Step 7.** Frontend phải vẫn typecheck, vì `schema.ts` đổi: `cd frontend && npm run typecheck && npm run typecheck:e2e`. Nếu lỗi chỉ vì enum bị bớt, sửa tối thiểu ở chỗ đó; phần dọn frontend còn lại để 4b.
- [ ] **Step 8.** Commit `refactor(execution): keep only Claude, Codex and Gemini harness adapters (P3b wave 4a, F-02)`. Commit body ghi dependent và risk từ GitNexus.
- [ ] **Step 9.** Ghi trạng thái 4a vào 17 §5 và `docs/fork/README.md`, sửa `clusters.json` nếu có package bị xoá. Chạy `node scripts/feature-map/feature-map.mjs && node scripts/ddd-spec/check-consistency.mjs`. Commit `docs(fork): P3b wave 4a recorded`.
- [ ] **Step 10.** Chạy kiểm như CI (danh sách ở phần "Kiểm cuối mỗi đợt" bên dưới), rồi `/code-review medium`, merge và đợi CI.

## Đợt 4b: Frontend (nhánh `feat/p3b-w4b`)

- [ ] **Step 1.** Viết test Review Focus 1 (frontend): session có `harness: "aider"` vẫn hiện, với icon và nhãn mặc định.
- [ ] **Step 2.** Tìm nhánh riêng theo id của harness bị xoá. Dùng `git grep -nwE '"(aider|amp|...)"' -- frontend/src ':!frontend/src/api/schema.ts'`, viết đủ 39 id (không tính opencode).
  - Bỏ nhánh, case, map entry và hằng số của chúng.
  - Giữ nguyên nhánh của `claude-code`, `codex`, `gemini`.
- [ ] **Step 3.** Xoá icon của harness bị xoá trong `renderer/assets/agents`, cùng mục tương ứng trong map icon. Icon mặc định phải còn.
- [ ] **Step 4.** Test:
  - xoá test riêng của harness bị xoá;
  - test chung dùng harness bị xoá làm ví dụ thì đổi sang `codex` hoặc `claude-code`, giữ giá trị mong đợi.
- [ ] **Step 5.** i18n:
  - xoá key chỉ dành cho harness bị xoá, trong cả 10 locale;
  - kiểm không còn chỗ dùng, kể cả key ghép động;
  - chỉ xoá đúng dòng.
- [ ] **Step 6.** Kiểm `frontend/src/docs/content` (trang `agent-setup`, `platforms`…): bỏ mục harness đã xoá. Docs tiếng Anh viết tiếng Anh.
- [ ] **Step 7.** Chạy kiểm như CI, rồi commit `refactor(frontend): drop UI special cases for removed harnesses (P3b wave 4b, F-02)` và commit docs. Sau đó review medium, merge và đợi CI.

## Đợt 4c: Chuyển e2e sang Claude ACP, xoá opencode (nhánh `feat/p3b-w4c`)

- [x] **Step 1.** Đọc `chatdriver/claudeacp` để biết lệnh và tham số khi launch `claude-agent-acp` (tên binary, cách tìm qua PATH, biến môi trường).
- [x] **Step 2.** Viết shim Claude ACP cho e2e giống shim `opencode` hiện có. Shim chạy `TestFakeSmokeACP`/`TestFakeApprovalACP`, đặt `AO_CLAUDE_ACP_COMMAND` qua `t.Setenv`, và cung cấp binary `claude` giả với version/auth cần thiết.
  - Chuyển các test shim trong `smoke_stub_test.go` và `chat_approval_restart_stub_test.go` sang `"harness": "claude-code"`, giữ nguyên số case và assert.
  - `chat_persistent_acp_host_test.go` là live test (binary thật, gate `AO_LIVE_*`), không shim: giữ nguyên hai test Claude đang có, bỏ hai test OpenCode tương đương; bỏ luôn hai Cursor live test đã lỗi thời từ 4a. Không đổi tên thành test Claude bổ sung trùng lặp.
  - `TestFirstTaskStartupRetryAfterDaemonSIGKILL` phải resolve approval sau restart: Claude Code cần bước đó trước khi tiếp tục task đầu; shim OpenCode cũ không có approval gate này.
  - Nếu `claudeacp` có bước kiểm khiến không shim được (ví dụ bắt buộc có Claude thật), dừng và báo kèm lý do. Khi đó giữ `opencode` làm harness test và ghi vào 17.
- [x] **Step 3.** Chạy test shim smoke/approval và so sánh số case với `main`; xác nhận hai Claude live restart test vẫn còn. Sau đó grep backend e2e để không còn harness đã xoá. Xoá `opencode`, `opencodev2`, `opencodeacp`, `opencodev2acp`, `opencodeidentity`, cùng các nhánh opencode ở backend (`service/chat/service.go` có 2 chỗ) và frontend.
- [x] **Step 4.** Chạy kiểm như CI, commit, review medium, merge và đợi CI. Cập nhật 17 §4: bỏ ghi chú "giữ opencode cho smoke".

## Đợt 4d: Dời vào `backend/integrations/*` (nhánh `feat/p3b-w4d`) — hoàn tất

Làm theo cách của plan đợt 3: `scripts/move-go-package.mjs`, mỗi commit phải qua `scripts/check-import-only-diff.mjs`, chạy GitNexus `impact` trước khi dời.

| Từ (dưới `backend/`) | Đến (dưới `backend/`) |
|---|---|
| `internal/adapters/agent/gemini` | `integrations/gemini/gemini` |
| `internal/adapters/chatdriver/geminiacp` (giữ nguyên live test) | `integrations/gemini/geminiacp` |
| `internal/adapters/agent/claudecode` | `integrations/claude/claudecode` |
| `internal/adapters/chatdriver/claudeacp` | `integrations/claude/claudeacp` |
| `internal/adapters/agent/codex` | `integrations/codex/codex` |
| `internal/adapters/chatdriver/codexappserver` | `integrations/codex/codexappserver` |
| `internal/adapters/chatdriver/codexproto` | `integrations/codex/codexproto` |
| Codex protocol fixture | `integrations/codex/codexproto` |

- [x] Dời lần lượt Gemini, Claude, Codex; mỗi harness một commit import-only. Commit: `4be95e9304`, `d6c1434c3a`, `0af3e5d178` (Codex proto generator fix riêng: `f9adbc137b`).
- Hạ tầng dùng chung (`agentbase`, `activitystate`, `hookutil`, `chatdriver/acp`, `persistenthost`…) giữ nguyên ở Substrate; ghi vào 17.
- Giữ `backend/internal/integration` (số ít) cho integration test (`package integration`).
- [x] Đóng đợt: kiểm full suite theo danh sách dưới, smoke, `npm run api` (`openapi.yaml` và `schema.ts` không đổi), cập nhật 17 §5, `docs/fork/README.md`, `docs/gemini-cli.md` và `path-areas.json`.
- [x] Tách cập nhật plan, tài liệu và `path-areas.json` khỏi các commit dời. Các commit tài liệu/path riêng: `75ab1cf295`, `339f2189ff`, `64bc633d67`, `ee1c65c886`.
- GitNexus `detect-changes --scope compare --base-ref main`: **176 file / 14 symbol / 0 flow, low**. Các thay đổi biểu thị package move/generator và tài liệu; không phát hiện flow bị ảnh hưởng.
- Credential timeout: `TestProviderModelsSlowCLIReportDoesNotStarveTheProviderRequest` pass trên `main` và nhánh; toàn bộ package Claude/Codex pass trên cả hai.
- Tmux duplicate session: dọn session stale `TestRuntimeIntegrationDeliversEn-22d2f074`; toàn bộ package tmux pass trên `main` và nhánh. Không còn test nào chỉ đỏ trên nhánh.
- Regression OpenCode cũ: `TestListAndGetSessionsWithRemovedHarnesses` pass; dùng SQLite fixture 4c, list thấy đủ session và get trả đúng harness gồm `opencode`/`opencode-v2`. Không gọi spawn.
- `npm run api` pass với `openapi-typescript 7.4.4`; `git diff --exit-code -- backend/internal/httpd/apispec/openapi.yaml frontend/src/api/schema.ts` pass, diff rỗng.
- Kiểm cuối: Go build/vet, frontend typecheck, Product UI, docs i18n/test/build, smoke, Electron boundary, feature-map/DDD consistency đều pass. Ngoại lệ đã biết: full frontend Vitest có lỗi ngày build `May 7`/`May 6` và một lỗi queue ở `artifact-snapshots` (chạy riêng pass 14/14); golangci-lint còn hai `unconvert` ở `procmem`; scripts test vướng `mapfile` trên macOS Bash 3.2; `check_areas.py` còn 8 dead glob có sẵn. Không có lỗi 4d còn lại.

## Kiểm cuối mỗi đợt (chạy tuần tự)

- `cd frontend && npm run typecheck && npm run typecheck:e2e`
- `cd packages/product-ui && npm ci && npm run typecheck && npm test`
- `cd frontend/src/docs && npm ci && npm run check:i18n && npm test && npm run build`
- `cd frontend && npx vitest run`: chạy một mình. Chỉ được fail `HarnessUpdateNotice` "shows build dates"; file fail vì timeout thì chạy riêng để xác nhận.
- `cd backend && gofmt -l . && go vet ./... && golangci-lint run --timeout 15m ./...`
- `cd backend && go test ./...`, chỉ được fail ở các package đã biết.
- Electron boundary, chạy trong `backend/`:
  ```bash
  E=$(node -p "require('../frontend/node_modules/electron')")
  AO_MUX_ELECTRON=$E AO_BOUNDARY_ELECTRON=$E go test -count=1 -run 'TestMuxOriginElectron|TestBrowserBoundaryElectron' ./internal/httpd/
  ```
- Test `scripts/` (chỉ được fail `go-test-parallel.sh`):
  ```bash
  node --test scripts/*.test.mjs $(find scripts -mindepth 2 -name '*.test.mjs' -not -path '*/node_modules/*')
  ```
- `python3 .github/scripts/contributor-project/scripts/check_areas.py --ref HEAD`: chỉ được còn 8 dead glob có sẵn; glob của file đã xoá thì xoá khỏi `path-areas.json`.
- `frontend/scripts/ci-vitest-always-run.txt`: bỏ file test đã xoá.
- `node scripts/feature-map/feature-map.mjs && node scripts/ddd-spec/check-consistency.mjs`

## Kết quả 4a

- Đã xoá 39 adapter agent, 15 chat driver, khoảng 30 reviewer adapter, 18 giá trị reviewer harness và hằng số domain tương ứng. Đã xoá khoảng 200 test riêng của harness bị xoá; test dùng chung được đổi sang harness còn lại, giữ giá trị mong đợi.
- 3 test Review Focus (backend) pass. `go vet`, `gofmt` sạch; `golangci-lint` chỉ còn 2 `unconvert` của `procmem`. OpenAPI không đổi path, chỉ bớt giá trị enum.
- Sự cố: lệnh `git checkout main -- .` chạy nhầm đã ghi đè sửa đổi chưa commit; đã khôi phục bằng `git reset --hard HEAD` rồi làm lại, không mất commit WIP của Codex.
- Việc còn lại cho 4b: `systeminstall` (`Target*`, installer, kế hoạch update của harness bị xoá), parser `observe/usage` cùng `SourceRoots`, và các chuỗi kiểu `"cursor"` còn sót ở `session_manager`/`shellterm`.

## Kết quả 4b → Frontend

- Đã dọn special-case UI/icon và logo dmg của 39 harness bị xoá; giữ `claude-code`, `codex`, `gemini`, `opencode` và `opencode-v2`. Đã bỏ các trang Aider, Cursor harness và Hermes; cập nhật danh mục agent và 10 locale i18n, chỉ xoá key không còn chỗ dùng. Ảnh nền dmg được sinh lại từ SVG; còn bốn logo family Claude Code, Codex, Gemini và OpenCode.
- Đã xoá test riêng cho hành vi harness đã bỏ (model entry của Open Interpreter/Mastra Code, mode/variant/thinking của Cursor, Chat-only của Docker/Unreal, cùng các trường hợp harness-specific khác). Test hành vi chung chuyển fixture sang Gemini/Codex và giữ assert; test onboarding installer tổng quát giữ `unreal-agent` làm ID giả để chứng minh endpoint chấp nhận mọi plan. `future-agent` chỉ dùng làm agent giả cho fallback. Hai test chung của AgentSwitchPicker được giữ lại sau review. Test Aider ở AgentAvatar kiểm tra nhãn/icon mặc định.
- Giữ `cursor` trong editor handoff/settings/launch và Cursor editor integrations. Đã bỏ Cursor Agent terminal color protocol (kèm `cursor-color-scheme` helper); giữ CSI color-scheme protocol dùng chung của OpenTUI. Giữ chuỗi `continue` là động từ, `copilot` là GitHub reviewer, và id lạ trong IPC parser là dữ liệu test đầu vào chung. Bỏ Cursor-specific independent mode khỏi project settings; `AgentModelField` theo selection mode từ catalog.
- `toAgentProvider` vẫn có 76 dependents, GitNexus risk MEDIUM; giữ pass-through chung chỉ cho harness được hỗ trợ và bỏ assert Prime Agent riêng. `cursorColorSchemeReplyForOutput` được GitNexus đánh CRITICAL, 1.050 impacts (2 direct); text search trước khi cắt chỉ thấy caller trực tiếp ở `XtermTerminal` và module test trong frontend. Kết quả impact có đường lan không khớp với text references, nhưng vẫn ghi nhận CRITICAL trong lần review.
- Nhóm component/hook/type mục tiêu: 7,193 pass, 2 fail trong suite lớn; ngày tháng `HarnessUpdateNotice` là lỗi được phép, `ReadOnlyFileView` pass riêng 11/11. Full frontend Vitest: 12,624 pass, 9 fail, 34 skip; ngoài lỗi ngày tháng, các file fail do tải nặng đều pass riêng: shell shortcut 86/86, AwakeControl 48/48, CloneRepositoryDialog 47/47, GlobalSettingsForm 50/50, API error ownership 2/2, ChatSteer 44/44, AgentAccountsSection 41/41. Docs i18n kiểm tra đủ 16 locale (46/46, missing 0), docs test 18/18 và build 157/157 trang. Product UI 182/182; typecheck và typecheck:e2e pass.

## Kết quả 4c

- Chuyển `TestFakeSmokeACP` và `TestFakeApprovalACP` sang shim `claude-agent-acp` qua `AO_CLAUDE_ACP_COMMAND`; hai nhóm test shim pass **3/3** cả trên nhánh và trên `main` (không đổi số case). Giữ nguyên hai live Claude ACP restart test; xoá hai live OpenCode test trùng lặp và hai Cursor live test đã lỗi thời từ 4a. Resolve approval sau restart trong `TestFirstTaskStartupRetryAfterDaemonSIGKILL`, vì Claude cần approval gate trước khi tiếp tục task đầu; shim OpenCode cũ không có gate này.
- Xoá các adapter, chat driver, identity, reviewer, installer, provider catalog và nhánh UI riêng của OpenCode/OpenCode-v2. Giữ session lịch sử để đọc/mở và fallback icon/nhãn; giữ wheel PageUp/PageDown cùng tên tiến trình trong wake guard cho session/process OpenCode cũ còn chạy. Không cho chọn/spawn harness đã xoá. Không đổi DB hoặc route; OpenAPI và `schema.ts` chỉ bớt enum harness.
- Audit backend theo đúng diff tìm thấy **27** dòng hàm test bị xoá/đổi tên ngoài package OpenCode (khác số 82 ban đầu): **7** test/hành vi được chuyển, đổi tên hoặc mở rộng; **20** test còn lại chỉ cho Cursor đã xoá ở 4a hoặc code/harness OpenCode đã xoá. Ba test Homebrew chuyển sang Claude Code giữ nguyên assert; test cập nhật official installer cạnh session đang chạy được khôi phục bằng fixture Codex. `go.work.sum` sạch, không commit.
- Audit frontend tìm thấy **29** dòng test bị xoá ban đầu: **6** hành vi chung còn sống được phục hồi/chuyển fixture sang harness giữ lại hoặc dữ liệu tổng quát; **23** test còn lại chỉ cho harness, asset hoặc hành vi đã xoá. Test AgentOutline cho cặp logo OpenCode bị giữ xoá vì không harness nào còn giữ có cặp SVG sáng/tối.
- Backend: test shim **3/3** trên nhánh và `main`; `TestSmokeProjectSessionWorktreeDiff` **1/1**; `go build ./...`, `go vet ./...` pass; lint chỉ còn 2 lỗi `unconvert` đã cho phép. Full `go test ./...` còn các lỗi đã biết ở `claudecode`, `codex`, `tmux`; `e2e` pass. Electron boundary pass; test scripts **96/97**, lỗi duy nhất là `mapfile` trên bash macOS 3.2; `check_areas.py` còn đúng **8** dead glob có sẵn. GitNexus `detect-changes`: **214 file / 1.088 symbol / 17 flow, CRITICAL**; luồng spawn/start, installer và e2e bị tác động khớp với harness bị xoá. Impact trực tiếp và kết quả grep tay được ghi trong commit backend.
- Frontend: typecheck và typecheck:e2e pass; Product UI **183** test pass; docs kiểm đủ **16 locale × 46 key**, 0 missing; docs test **18/18**, build **154** trang. Full Vitest cuối: **676** file pass, **1** file fail chỉ ở `HarnessUpdateNotice` “shows build dates”; tổng **12.638 pass, 3 skip, 1 fail**. Sáu file test được phục hồi/chuyển fixture chạy focused pass **747/747**; hai file terminal chạy lại sau khi giữ runtime compatibility pass **255/255**. GitNexus `detect-changes`: **87 file / 67 symbol / 17 flow, CRITICAL**; luồng harness installer và terminal bị tác động khớp với dọn UI/runtime của F-02.
- Main sau backend merge: commit kiểm tra cuối trước rebase `a851e6d`, `ci-ok` success và **21/21** check success. Frontend đã rebase lên commit đó (`9ba7c28`); sau khi test bắt lỗi và sửa stale props trong terminal wheel handler, `XtermTerminal` pass **185/185**, typecheck pass, review medium báo không còn lỗi cần xử lý. Full Vitest **676/677** file pass trước sửa hẹp này; lỗi duy nhất vẫn là ngày `May 7`/`May 6` đã cho phép.
- GitNexus sau rebase báo **80 file / 6 symbol / 0 flow, low**, đồng thời cảnh báo index main checkout cũ hơn nhánh 10 commit; coi kết quả đó là stale, không phải bằng chứng không có phụ thuộc. Diff được review tay; lượt detect trước đó ghi **87 file / 67 symbol / 17 flow, CRITICAL**, tập trung vào installer và terminal. Backend commit body đã ghi impact và phụ thuộc.
- Frontend merge commit `7fb2f37053`: `ci-ok` success, **21/21** checks success. GitNexus `analyze --index-only` hoàn tất sau merge; detect lại từ base `a851e6d` ghi **80 file / 108 symbol / 17 flow, CRITICAL**. Review medium cuối không còn lỗi cần xử lý. F-02 4c hoàn tất; chưa bắt đầu 4d.
