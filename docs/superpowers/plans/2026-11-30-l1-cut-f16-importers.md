# L1 F-16: thu hẹp importer session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chỉ giữ importer session cho Claude Code, Codex, Conductor và Gemini; xoá các nguồn còn lại (K5). Import của 4 nguồn giữ lại phải chạy y như cũ.

**Architecture:**
- Cắt theo danh sách nguồn: xoá phần đăng ký trong `harnessImporters`, file parser của từng nguồn ở `service/sessionimport`, và file `session_import_<nguồn>*` ở `execution/session_manager`.
- Harness (F-02) giữ nguyên: chỉ bỏ phần import của harness đó.

**Tech Stack:** Go, TypeScript/React, Vitest, GitNexus CLI.

**Spec:** `docs/superpowers/specs/2026-11-27-ddd-platform-restructure-design.md` (§L1, K5); 17 §3 và §4 hàng F-16.

## Quyết định của chủ sản phẩm (2026-11-30)

- **Giữ:** Claude Code, Codex, Conductor (đọc `conductor.db` với `mode=ro`, theo ngoại lệ trong CLAUDE.md), Gemini (khớp với việc F-02 giữ harness Gemini).
- **Xoá:** Agy, Aider, Cline, Codewhale, Copilot, Crush, Cursor, DeepSeek, Droid, FX, Grok, Kilocode, Kimchi, Kimi, Memcode, OMP, OpenCode, OpenHands, Pi, PrimeAgent, Qwen, và mọi nguồn khác có trong `harnessImporters`.
- **Không thuộc F-16 dù `clusters.json` gộp vào:**
  - import project: `service/importer` (GitHub), `service/devimport`, `devimport`, `legacyimport`;
  - các route `/api/v1/import`, `/api/v1/imports/*`, `/api/v1/dev/import-projects`;
  - import profile trình duyệt.

  Các phần này giữ nguyên, và `clusters.json` được sửa cho đúng.

## Số đo (`d982614`, 2026-11-30)

- `service/sessionimport`: 27 file nguồn, 34 file test, 13.2k dòng. Mỗi nguồn có `<nguồn>.go` và `<nguồn>_test.go`. `harness.go` đăng ký 24 harness.
- `execution/session_manager`: khoảng 60 file `session_import_*`, trong đó phần lớn là file riêng của từng nguồn (cline, codewhale, crush, cursor, fx, grok, kilocode, omp, openhands, qwen…).
- Một importer có thể dùng chung parser của harness khác (`importer.as`, `piFamilyReader`). Conductor đọc qua lịch sử của agent bên dưới nó (Claude/Codex), nên phải giữ đủ đường đi đó.

## Global Constraints

- Không đổi bảng SQLite, không viết migration. `session_import_messages` vẫn giữ. Session đã import từ nguồn bị xoá vẫn phải mở và hiển thị được, vì dữ liệu nằm trong DB của AO.
- Không đổi route và không đổi hình dạng API. Nếu OpenAPI có enum nguồn, chỉ được bớt giá trị; sinh lại bằng `npm run api`.
- Không xoá harness (adapter, `domain.Harness*`, chat driver). Việc đó thuộc F-02.
- Chạy GitNexus `impact` upstream trước khi xoá; ghi dependent vào commit body.
- Không commit `go.work.sum`. Làm trên nhánh `feat/l1-cut-f16`, worktree `../aio-cut-f16`.

## Review Focus

1. **Conductor vẫn import được.** Chat Conductor chạy Claude và chạy Codex đều vẫn hiện, vẫn giữ tiêu đề và giới hạn của Conductor. Test hiện có của `conductor_test.go` và các test Conductor trong `service_test.go` phải pass, không được sửa giá trị mong đợi.
2. **Parser dùng chung:** nếu nguồn bị xoá có helper mà nguồn giữ lại dùng (vd. `walkSources`, `jsonlKey`, `piFamilyReader`), helper phải còn. Test của Claude, Codex và Gemini pass mà không phải sửa.
3. **Session đã import trước đây:** session có `harness` thuộc nguồn bị xoá vẫn liệt kê và mở được. Viết test mới: tạo session import từ một nguồn đã xoá (vd. Kimi) trực tiếp trong store, rồi khẳng định list/get vẫn trả về nó.
4. **Quét không còn đụng thư mục của nguồn đã xoá.** Viết test mới: dựng `HOME` tạm có thư mục của một nguồn đã xoá (vd. `~/.kimi/...`), rồi khẳng định scan không trả ứng viên nào từ đó.
5. **Frontend:** nếu UI có danh sách nguồn import hoặc icon riêng cho từng nguồn, bỏ các nguồn đã xoá. Không được làm vỡ hiển thị session cũ có `harness` thuộc nguồn đã xoá.

## Task 1: Backend

- [ ] Chạy `npx gitnexus impact New --file backend/internal/service/sessionimport/service.go --direction upstream --repo ai-orchestrator`, ghi kết quả vào commit body.
- [ ] Viết test Review Focus 3 và 4. Test 4 phải fail trước khi xoá.
- [ ] Xoá đăng ký, parser và test của các nguồn bị xoá ở `service/sessionimport`. Xoá file `session_import_<nguồn>*` ở `session_manager`, và bỏ các nhánh riêng của nguồn trong file dùng chung (`session_import.go`, `session_import_harness.go`…).
- [ ] Chạy `cd backend && go build ./... && go vet ./... && gofmt -l .`, rồi `go test -count=1 ./internal/service/sessionimport/... ./internal/execution/... ./internal/httpd/... ./internal/daemon/ ./internal/cli/`. Expected: PASS, chỉ fail ở các test đã biết.
- [ ] Chạy `npm run api`. Expected: path không đổi.
- [ ] Commit `refactor: keep session importers for Claude, Codex, Conductor and Gemini only (L1 F-16)`.

## Task 2: Frontend và đóng đợt

- [ ] Rà `SessionImportDialog` và các chỗ liệt kê nguồn import; bỏ nguồn đã xoá (Review Focus 5).
- [ ] Sửa `scripts/feature-map/clusters.json`: F-16 chỉ còn `internal/service/sessionimport` và route `/api/v1/session-import`. Gán phần import project về đúng cụm (đọc 17 để chọn; không rõ thì để F-19 Substrate và ghi lý do). Chạy `node scripts/feature-map/feature-map.mjs`.
- [ ] Chạy đủ các lệnh kiểm như "Kiểm cuối" của plan `2026-11-28-l1-cut-f13-f14.md` (đợt C): typecheck, `typecheck:e2e`, product-ui, docs, full vitest, gofmt/vet/golangci-lint, full `go test`, `npm run api`, Electron boundary, `scripts/`, `check_areas`.
- [ ] Sửa `docs/fork/README.md` và 17 §4/§5: đánh dấu F-16 đã cắt, ghi 4 nguồn được giữ. Chạy `node scripts/ddd-spec/check-consistency.mjs`.
- [ ] Commit `docs(fork): L1 F-16 importer cut recorded`.
- [ ] Chạy `/code-review medium`, sửa lỗi, rồi merge, push và chờ CI.

## Kết quả

- Review sau khi cắt (2026-11-30): đợt đầu xoá nhầm phần mở lại của session đã import. Đã khôi phục ở `session_manager` các hook env cấu hình (`importedHarnesses`), kiểm tra writer đang mở (`qwenSessionLive`, `ompSessionLocked`, hook `ownedElsewhere`, `importedProcessNames`) và loại trừ `.crush/crush.db*` khi chép workspace. F-16 chỉ bỏ quét và import chat mới của 21 nguồn; session cũ vẫn mở lại như trước. `refreshImportArchive` bỏ qua harness không còn importer (`sessionimport.HasImporter`), các test đọc lại parser của nguồn đã xoá bị bỏ.
