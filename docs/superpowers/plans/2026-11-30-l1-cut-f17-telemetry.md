# L1 F-17: cắt telemetry gửi ra ngoài Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xoá mọi đường gửi telemetry và lỗi ra dịch vụ bên ngoài (PostHog, Sentry) ở daemon, Electron main và renderer (K5). Giữ telemetry local (`telemetry_event` trong SQLite) và log.

**Architecture:**
- Mốc hành vi: sau khi cắt, app phải chạy **y như hôm nay khi `AO_TELEMETRY_REMOTE=off`, `AO_SENTRY_DSN` rỗng và bản build không có key PostHog/Sentry**. Đó cũng là cấu hình mặc định của bản dev (`config.go`: `Remote: TelemetryRemoteOff`).
- Mọi thay đổi chỉ là xoá nhánh "remote bật" và dọn thứ chỉ phục vụ nhánh đó.
- Ba commit, commit nào cũng phải build, typecheck và test xanh:
  1. backend;
  2. Electron main, renderer và build;
  3. docs.

**Tech Stack:** Go, TypeScript/React/Electron, Vitest, GitNexus CLI.

**Spec:** `docs/superpowers/specs/2026-11-27-ddd-platform-restructure-design.md` (§L1, K5); 17 §3 và §4 hàng F-17; luật "De-vendor" ở `AGENTS.md`.

## Số đo (`main` sau C2, 2026-11-30)

**Backend:**
- `internal/adapters/telemetry`: 33 file.
  - Chỉ phục vụ remote: `posthog.go`, `identity.go`, `cohort.go`, `tenure.go`, `environment.go`, `osversion_*.go`, `ratelimit.go`, `aggregate.go`, `daily.go`, `optout.go`, `denylist.go`, `onboarding.go`, `milestones.go`, `fanout.go`, cùng test của chúng. Phải kiểm từng file bằng compile và grep trước khi xoá.
  - Phần local: `localsqlite.go`, `noop.go`.
- `internal/observe/sentryobs`: có 19 package không phải test dùng nó, là nơi duy nhất import `github.com/getsentry/sentry-go`. Các package dùng nó:
  - `daemon` (gồm `daemon.go`, `telemetry_wiring.go`, `awake_wiring.go`, `browser_chrome.go`, `harness_update_warmup.go`, `session_search_wiring.go`, `supervisor`);
  - `execution/session`, `execution/session_manager/sentry.go`;
  - `httpd/log.go`, `httpd/recover.go`;
  - `observe/reaper`;
  - `quality/observe/scm`, `quality/prpreview`;
  - `service/chat/sentry.go`, `service/linkpreview`, `service/systeminstall`;
  - `task/observe/trackerintake`;
  - `telemetrymeta/errors.go`.
- `daemon/telemetry_wiring.go` dựng chuỗi PostHog. Khi `Remote != posthog`, sink chỉ là `NewLocalSQLiteSink`.
- `config.go` có `TelemetryRemote`, `PostHogKey`, `PostHogHost`, `DefaultTelemetryPostHogHost`, `SentryDSN`, và env `AO_TELEMETRY_REMOTE`, `AO_TELEMETRY_POSTHOG_KEY`, `AO_TELEMETRY_POSTHOG_HOST`, `AO_SENTRY_DSN`.
- Route identity:
  - `GET /api/v1/telemetry/identity` (có trong OpenAPI);
  - `POST /internal/telemetry/identity` (loopback, desktop gửi CloudUserID và opt-out).
- `CloudUserID` / `cloudUserId`: khoảng 105 chỗ ở backend và frontend.

**Frontend:**
- Dependency: `posthog-js`, `@sentry/electron`, `@sentry/vite-plugin`.
- Renderer:
  - `lib/telemetry.ts` (1623 dòng) gửi thẳng lên PostHog bằng `posthog.capture`. Event renderer **không đi tới sink local nào**.
  - 41 file không phải test import nó qua các helper `*-telemetry.ts`.
  - `lib/sentry.ts`, `lib/onboarding-telemetry*.ts`;
  - `stores/analytics-opt-out-store`;
  - dòng "Analytics" ở `components/settings/GeneralSettingsSection.tsx` (`AnalyticsRow`).
- Main:
  - `main/sentry-main.ts`, `main/main-error-capture.ts`, `main/telemetry-identity.ts`, `main/telemetry-policy-file.ts`, `main/desktop-telemetry-controller.ts`;
  - đoạn fetch `/api/v1/telemetry/identity` trong `main.ts`;
  - `main/auto-updater.ts`, `main/lifecycle-log.ts`, và các chỗ khác có nhắc Sentry.
- Shared: `shared/posthog-config.ts`, `shared/sentry-config.ts`, `shared/observability.ts`, `shared/cloud-account.ts`, `shared/onboarding-failures.ts`.
- Build: `vite.sentry.ts`, plugin Sentry trong `vite.main.config.ts` / `vite.renderer.config.ts`, `POSTHOG_ORIGINS` trong CSP của `vite.renderer.config.ts`, và các chỗ liên quan trong `forge.config.ts`.
- Test liên quan: `forge.config.test.ts`, `release-workflows.test.ts`, `vite.sentry.test.ts`, `telemetry*.test.ts`, `sentry*.test.ts`.

**Docs:** `docs/telemetry.md`, `docs/posthog-cost-controls.md`, `docs/fork/devendor-log.md`.

## Quyết định (chủ sản phẩm đã chốt K5 "Xoá remote, giữ local")

1. **Giữ:**
   - `LocalSQLiteSink`, `NoopSink`, `ports.EventSink`, `ports.TelemetryEvent`;
   - các bảng `telemetry_event`, `telemetry_lifetime_sessions`, `session_telemetry`;
   - mọi chỗ `sink.Emit(...)` ở backend (vẫn ghi local);
   - `telemetrymeta` (kind, surface, fingerprint, failure site).
2. **`sentryobs` giữ nguyên tên package và API export ở đợt này**, để không phải sửa 19 package gọi nó:
   - Hàm thuần giữ nguyên: `Repeat`, `IsRepeat`, `IsFaultCode`, `IsServerTimeout`, `ShouldCaptureStatus`, `Area`, `InstallInErrorSample` nếu còn chỗ dùng.
   - Hàm capture (`CaptureError`, `CaptureErrorAsync`, `CaptureBackground`, `CapturePanic`) thành no-op.
   - `Init` thành no-op, trả `nil`. `Enabled()` trả `false`. `Flush` và `Drain` thành no-op. `SetPolicyCheck` thành no-op.
   - `RecoverBackground()` **phải giữ hành vi**: vẫn `log.Printf` panic kèm stack, rồi `panic(rec)` lại, giống hệt hôm nay. Chỉ bỏ lời gọi `CapturePanic`.
   - Xoá `github.com/getsentry/sentry-go` khỏi `go.mod` và `go.sum` bằng `go mod tidy`. Chỉ commit `go.mod` và `go.sum`, **không** commit `go.work.sum`.
   - Đổi tên `sentryobs` thành `platform/observability` thì để P3b làm. Ghi vào 17 §5.
3. **Identity và opt-out:**
   - Opt-out hiện chỉ chặn việc gửi đi: chuỗi local không đọc opt-out, và `configureUsageRecording` chỉ chạy khi remote là posthog. Vậy sau khi cắt, opt-out không còn tác dụng. Xoá:
     - `Identity` và `standaloneIdentity`;
     - hai route identity;
     - `ports.TelemetryIdentityStore`, nếu không còn chỗ dùng;
     - marker opt-out, `analytics-opt-out-store`;
     - `AnalyticsRow` trong Settings, và key i18n của nó nếu không còn chỗ dùng.
   - **Kiểm trước khi xoá:** nếu tìm thấy chỗ nào đọc opt-out để chặn ghi local, thì dừng, giữ nguyên phần opt-out và ghi lại lý do.
4. **GitHub login resolver** (`startGitHubLoginResolver`) chỉ chạy khi remote là posthog và chỉ dùng để gắn `github_actor` vào event gửi đi. Xoá nó.
5. **Renderer:**
   - Giữ chữ ký các hàm export của `lib/telemetry.ts` mà 41 file đang gọi (`captureRendererEvent`, `captureRendererEventOnUnload`, `captureRendererException`, `addRendererExceptionStep`, `initTelemetry`, `withTelemetryContext`, các hàm `reserve*`…), để không phải sửa 41 file. Thân hàm gửi đi thành no-op:
     - `captureRendererEvent` trả `false`;
     - `initTelemetry` trả `false`.
   - Xoá các hàm chỉ dành cho PostHog hoặc Cloud user, cùng chỗ gọi chúng: `identifyCloudUser`, `noteCloudSignInWebVisitor`, `clearCloudUser`, `stopPostHogForOptOut`, `resumePostHogAfterOptIn`, `applyAnalyticsOptOut`, `setCloudTelemetryContext`, `buildPostHogConfig`, `sanitizePostHogEvent`, `postHogEventName`.
   - Các helper `*-telemetry.ts` giữ nguyên.
   - Dọn sâu hơn (xoá hẳn 41 chỗ gọi) là đợt sau, không làm ở đây.
6. **Electron main:**
   - Xoá Sentry main và identity hand-off.
   - Lỗi chưa bắt (uncaught) vẫn phải được xử lý và ghi log như khi không có DSN hôm nay. Đọc `main-error-capture.ts` để giữ đúng đường không-DSN.
7. **Build:**
   - Xoá plugin Sentry và `POSTHOG_ORIGINS` khỏi CSP.
   - CSP chỉ được **bớt** origin PostHog, không thêm gì.
8. **Không đổi:**
   - OpenAPI, trừ việc bớt path `/api/v1/telemetry/identity` và schema chỉ nó dùng;
   - bảng SQLite (không migration);
   - key lưu trữ local khác;
   - telemetry local ở backend.

## Global Constraints

- Làm trên nhánh `feat/l1-cut-f17`, worktree `../aio-cut-f17`. Không push, không merge: người review sẽ làm.
- Không commit `go.work.sum`. Commit message không thêm dòng attribution.
- Trước khi xoá: chạy GitNexus `impact` upstream cho `NewPostHogSink`, `sentryobs.Init`, `NewIdentity`, với `--repo ai-orchestrator`. Ghi danh sách dependent vào commit body.
- **Không xoá test của tính năng local.** Test vừa kiểm local vừa kiểm remote thì chỉ bỏ phần assert remote, giữ phần local. Test chỉ kiểm remote (PostHog payload, Sentry event, identity hand-off) thì xoá.
- Không sửa giá trị mong đợi của test local để cho pass. Test local fail nghĩa là đã làm hỏng hành vi local: sửa code, không sửa test.
- Không đổi định dạng file không liên quan: không reformat JSON, không đổi thụt lề, không đổi thứ tự key i18n.
- Không đụng skill docs (`.claude/skills/*`), ADR, hay marker trong docs, trừ khi plan ghi rõ.
- Docs tiếng Việt (`docs/fork/*`, plan) viết bằng tiếng Việt. Docs tiếng Anh (`docs/telemetry.md`) viết bằng tiếng Anh.
- Dừng và báo nếu một thay đổi buộc phải đổi hành vi local.

## Review Focus

1. **`RecoverBackground` vẫn re-panic.**
   - Thêm test: gọi `defer sentryobs.RecoverBackground()` trong goroutine có panic.
   - Khẳng định panic vẫn lan ra ngoài (bắt bằng `recover` ở tầng ngoài), và log có chữ "daemon background panic".
   - Viết test trước khi sửa `sentryobs`; nó phải pass cả trước lẫn sau khi sửa.
2. **Event local vẫn ghi.**
   - Thêm test cho `newTelemetrySink` sau khi đổi: với `Telemetry.Events = true`, emit một event thì có một hàng trong `telemetry_event`.
   - Với `Events = false`, sink là `NoopSink`.
3. **Không còn đường mạng tới PostHog/Sentry.** Sau khi xong, các lệnh sau phải ra 0, trừ docs lịch sử (plans, pr-evidence) và `CHANGELOG`:
   - `git grep -nE "posthog|sentry-go|@sentry/|SENTRY_DSN|POSTHOG" -- backend frontend packages ':!*.md'`;
   - `git grep -n "CloudUserID\|cloudUserId" -- backend frontend/src ':!frontend/src/api/schema.ts'`.
4. **Settings vẫn mở được và không có dòng trống.** Sửa test hiện có của `GeneralSettingsSection` (nếu có) để khẳng định dòng Analytics không còn; các dòng khác vẫn hiện.
5. **Lỗi renderer và main không làm sập app.**
   - Test hiện có của `main-error-capture`, `preload-early-errors`, `side-launch-recovery` vẫn pass. Được bỏ assert Sentry, nhưng phải giữ assert ghi log và xử lý lỗi.
   - `captureRendererException(new Error("x"))` không throw.

## Task 1: Backend

**Files:**
- Sửa: `internal/observe/sentryobs/*.go`, `internal/daemon/telemetry_wiring.go`, `internal/daemon/daemon.go`, `internal/config/config.go` (+test), `internal/httpd/router.go`, `internal/httpd/api.go`, `internal/sharedkernel/ports/*` (nếu bỏ `TelemetryIdentityStore`).
- Xoá: các file chỉ phục vụ remote trong `internal/adapters/telemetry` (xem Số đo), `daemon_sentry_dsn_test.go`, `httpd/sentry_async_test.go`, `httpd/telemetry_identity_test.go`, cùng các test remote khác. Với mỗi file, kiểm bằng grep rằng không còn ai dùng.
- Sinh lại: `backend/internal/httpd/apispec/openapi.yaml`, `frontend/src/api/schema.ts` (bằng `npm run api` ở root).

- [ ] **Step 1.** Chạy 3 lệnh GitNexus `impact` (xem Global Constraints), lưu kết quả để ghi vào commit body.
- [ ] **Step 2.** Viết test Review Focus 1 (`TestRecoverBackgroundLogsAndRepanics` trong `sentryobs`) và Review Focus 2 (`TestNewTelemetrySinkWritesLocalOnly` trong `daemon`). Chạy `go test -count=1 -run 'TestRecoverBackgroundLogsAndRepanics' ./internal/observe/sentryobs/`. Expected: PASS, vì hành vi hiện tại đã đúng; test này giữ hành vi đó.
- [ ] **Step 3.** Biến `sentryobs` thành shim theo Quyết định 2, rồi chạy `go mod tidy` trong `backend/`.
- [ ] **Step 4.** Rút gọn `newTelemetrySink`: `Events=false` cho ra `NoopSink`, ngược lại cho ra `NewLocalSQLiteSink(...)`.
  - Bỏ giá trị trả về identity và `bool` nếu không còn chỗ dùng.
  - Xoá `configureUsageRecording`, `standaloneIdentity`, `startGitHubLoginResolver`.
  - **Giữ** `recordSlowWriteLocks`.
- [ ] **Step 5.** Xoá route identity, `Identity`, các field và env remote trong `config`, rồi các file remote trong `adapters/telemetry`.
  - Env `AO_TELEMETRY_REMOTE` và các env PostHog/Sentry: xoá phần đọc.
  - Nếu người dùng vẫn đặt `AO_TELEMETRY_REMOTE=posthog`, daemon vẫn phải khởi động. Thêm test config: đặt env đó, rồi `Load()` không lỗi.
- [ ] **Step 6.** Chạy `cd backend && gofmt -l . && go build ./... && go vet ./...`. Expected: `gofmt` không in gì, còn build và vet sạch.
- [ ] **Step 7.** Chạy `npm run api` ở root. Expected: `openapi.yaml` chỉ mất `/api/v1/telemetry/identity` và schema riêng của nó. Kiểm bằng `git diff --stat` và `git diff backend/internal/httpd/apispec/openapi.yaml | grep '^-  /'`.
- [ ] **Step 8.** Chạy `go test -count=1 ./internal/observe/... ./internal/daemon/... ./internal/httpd/... ./internal/adapters/telemetry/... ./internal/config/... ./internal/telemetrymeta/... ./internal/service/chat/... ./internal/execution/...`. Expected: PASS.
- [ ] **Step 9.** Commit `refactor: remove PostHog and Sentry export from the daemon; keep local telemetry (L1 F-17)`. Commit body ghi danh sách dependent từ GitNexus.

## Task 2: Electron main, renderer, build

**Files:**
- Sửa:
  - `frontend/package.json` và `frontend/package-lock.json` (chạy `npm uninstall posthog-js @sentry/electron @sentry/vite-plugin` trong `frontend/`; không sửa lock bằng tay);
  - `src/renderer/lib/telemetry.ts`, `src/main.ts`, `src/main/main-error-capture.ts`, `src/main/auto-updater.ts`, `src/main/lifecycle-log.ts`;
  - `src/renderer/lib/api-client.ts`, `src/renderer/lib/onboarding-*.ts`, `src/renderer/lib/palette-registry.ts`;
  - `src/renderer/components/settings/GeneralSettingsSection.tsx`;
  - `vite.main.config.ts`, `vite.renderer.config.ts`, `forge.config.ts`;
  - `src/shared/observability.ts`, `src/shared/onboarding-failures.ts`.
- Xoá:
  - `src/main/sentry-main.ts`, `src/main/telemetry-identity.ts`, cùng `src/main/telemetry-policy-file.ts` và `src/main/desktop-telemetry-controller.ts` nếu chỉ phục vụ remote;
  - `src/renderer/lib/sentry.ts`, `src/shared/posthog-config.ts`, `src/shared/sentry-config.ts`, `src/shared/cloud-account.ts` (nếu chỉ còn phục vụ telemetry);
  - `src/renderer/stores/analytics-opt-out-store.ts`, `vite.sentry.ts`;
  - các test chỉ kiểm remote: `telemetry.cloud.test.ts`, `sentry*.test.ts`, `vite.sentry.test.ts`, `telemetry-identity.test.ts`, phần Sentry trong `forge.config.test.ts` và `release-workflows.test.ts`.

- [ ] **Step 1.** Chạy `cd frontend && npx vitest run src/main src/shared src/renderer/lib src/renderer/components/settings > /tmp/f17-before.log`, ghi lại số test pass để so sau.
- [ ] **Step 2.** Gỡ 3 dependency bằng `npm uninstall`.
- [ ] **Step 3.** Sửa `lib/telemetry.ts` theo Quyết định 5. Mọi hàm export còn giữ không được import gì từ `posthog-js`.
- [ ] **Step 4.** Sửa main, shared, build và Settings theo Quyết định 3, 6 và 7.
- [ ] **Step 5.** Viết hoặc sửa test cho Review Focus 4 và 5.
- [ ] **Step 6.** Chạy `npm run typecheck && npm run typecheck:e2e`. Expected: PASS.
- [ ] **Step 7.** Chạy `npx vitest run` toàn bộ, **một mình, không chạy song song lệnh khác**. Expected: chỉ được fail `HarnessUpdateNotice` "shows build dates…". File nào fail vì timeout thì chạy riêng file đó để xác nhận.
- [ ] **Step 8.** Key i18n:
  - Xoá key của dòng Analytics và key chỉ dành cho PostHog/Sentry nếu không còn chỗ dùng, trong **cả 10** locale.
  - Chỉ xoá đúng dòng, không reformat file.
  - Kiểm không còn chỗ dùng, kể cả key ghép động `t(\`prefix.${x}\`)`.
- [ ] **Step 9.** Commit `refactor(frontend): remove PostHog and Sentry from the desktop app (L1 F-17)`.

## Task 3: Docs và kiểm cuối

- [ ] **Step 1.** Sửa các file sau:
  - `docs/telemetry.md` (tiếng Anh): chỉ còn telemetry local.
  - `docs/posthog-cost-controls.md`: xoá file.
  - `docs/fork/devendor-log.md`: ghi PostHog/Sentry đã gỡ.
  - `docs/fork/README.md`: thêm một dòng trạng thái F-17, viết theo kiểu các dòng F-14 C1/C2.
  - 17 §4 hàng F-17 và §5: đánh dấu đã cắt, ghi "`sentryobs` còn là shim no-op, đổi tên sang `platform/observability` ở P3b".
  - `scripts/feature-map/clusters.json` (F-17): bỏ package đã xoá.
- [ ] **Step 2.** Chạy đủ các lệnh kiểm sau, **tuần tự**:
  - `cd frontend && npm run typecheck && npm run typecheck:e2e`
  - `cd packages/product-ui && npm ci && npm run typecheck && npm test`
  - `cd frontend/src/docs && npm ci && npm run check:i18n && npm test && npm run build`
  - `cd frontend && npx vitest run` (chỉ được fail `HarnessUpdateNotice`)
  - `cd backend && gofmt -l . && go vet ./... && golangci-lint run --timeout 15m ./...` (chỉ được còn 2 lỗi `unconvert` ở `procmem/identity_darwin.go`)
  - `cd backend && go test ./...`. Chỉ được fail ở các package đã biết: `codex`, `claudecode`, `mimocode`, `modelcatalog`, `opencode`, `opencodev2`, `tmux`, `service/agent` (flake). Package khác fail thì chạy riêng; vẫn fail thì phải sửa.
  - Hai test Electron boundary, chạy trong `backend/` với `E=$(node -p "require('../frontend/node_modules/electron')")`: `AO_MUX_ELECTRON=$E AO_BOUNDARY_ELECTRON=$E go test -count=1 -run 'TestMuxOriginElectron|TestBrowserBoundaryElectron' ./internal/httpd/`
  - Test `scripts/` (chỉ được fail `go-test-parallel.sh`, lỗi `mapfile` trên bash 3.2): `node --test scripts/*.test.mjs $(find scripts -mindepth 2 -name '*.test.mjs' -not -path '*/node_modules/*')`
  - `python3 .github/scripts/contributor-project/scripts/check_areas.py --ref HEAD`: không thêm dead glob nào ngoài 8 cái có sẵn; glob của file đã xoá thì xoá khỏi `path-areas.json`.
  - `node scripts/feature-map/feature-map.mjs && node scripts/ddd-spec/check-consistency.mjs`
  - Các lệnh grep ở Review Focus 3.
- [ ] **Step 3.** Commit `docs(fork): L1 F-17 telemetry cut recorded`.
- [ ] **Step 4.** Báo cáo theo mẫu ở cuối prompt. Không push, không merge.


**Kết quả F-17 (2026-11-30):** Usage counters giữ nguyên ở store/query; không gọi `SetUsageTelemetryAllowed`. Event `ao.app.installed` bị bỏ cùng Identity.
