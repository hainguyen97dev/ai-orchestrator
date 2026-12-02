---
status: inventory
date: 2026-12-02
---

# P3b wrap-up: inventory packages còn trong adapters và service

Đối chiếu chỉ đọc trên `main` tại `d5fd690347`, sau khi merge 4d. Nguồn đối chiếu:

- Thiết kế đã duyệt: §5.5 (phase), §6 (lane và ranh giới sở hữu).
- `docs/fork/ddd-spec/17-feature-code-map.md`: §2–§5 (feature, package map, phần chưa gán, thứ tự dời).
- Cấu trúc hiện tại: `go list ./internal/adapters/... ./internal/service/...` trong `backend/`.

Phân loại: **A** = tài liệu chỉ rõ đích; **B** = được giữ ở substrate/hạ tầng dùng chung; **C** = chưa chốt đích/owner hoặc đang chờ quyết định. “A” ghi đích theo plan, không có nghĩa phải dời trong lượt wrap-up. Các package B ở lại substrate, không dời.

## `backend/internal/adapters/*`

| Package hiện tại | Phân loại | Đích / căn cứ |
|---|---|---|
| `internal/adapters` | B | Registry gốc; hạ tầng ACP/chat dùng chung. |
| `internal/adapters/agent/activitydispatch` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/activitystate` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/agentbase` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/authprobe` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/binaryutil` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/fake` | B | Helper/test adapter dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/hooksjson` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/hookutil` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/importcopy` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/modelcatalog` | B | Ở substrate; bọc ACL khi làm F-03 Provider. |
| `internal/adapters/agent/nativeconfig` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/agent/providerenv` | B | Ở substrate; bọc ACL khi làm F-03 Provider. |
| `internal/adapters/agent/registry` | B | Registry dùng chung; được nêu ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/terminalui` | B | Helper dùng chung của ba harness: Claude Code, Codex và Gemini. |
| `internal/adapters/chatdriver/acp` | B | Shared ACP substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/chatdriver/backgroundtasks` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/chatdriver/citation` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/chatdriver/commanddetail` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/chatdriver/nativeacp` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/chatdriver/persistenthost` | B | Shared ACP host; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/chatdriver/processenv` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/chatdriver/registry` | B | Hạ tầng ACP/chat dùng chung. |
| `internal/adapters/container/dockerreap` | B | Hạ tầng runtime/container; §17 §4 giữ `container/**` làm platform/framework. |
| `internal/adapters/runtime/conpty` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/runtime/conpty/ptyregistry` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/runtime/inputdelay` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/runtime/ptyexec` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/runtime/runtimeselect` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/runtime/tmux` | B | Runtime substrate; §17 §4 giữ `runtime/**` làm platform/framework. |
| `internal/adapters/systemexec` | B | Hạ tầng hệ thống; §17 §4 giữ `systemexec` làm platform/framework. |
| `internal/adapters/telemetry` | B | Local telemetry được giữ tại package này theo F-17 §3; remote telemetry đã cắt. |

## `backend/internal/service/*`

| Package hiện tại | Phân loại | Đích / căn cứ |
|---|---|---|
| `internal/service/agent` | B | Service agent dùng chung; ghi chú F-02 sau 4d giữ trong AO substrate. |
| `internal/service/automation` | C | F-11 giữ nguyên trạng, chờ chủ sản phẩm quyết; không sửa code hoặc đổi trạng thái feature map. |
| `internal/service/awake` | B | Awake desktop được giữ sau quyết định F-13; không phải chức năng remote/mobile. |
| `internal/service/awake/native` | B | Native support cho desktop Awake theo F-13. |
| `internal/service/chat` | B | Service chat dùng chung; ghi chú F-02 sau 4d giữ trong AO substrate. |
| `internal/service/cue` | C | F-11 giữ nguyên trạng, chờ chủ sản phẩm quyết; không sửa code hoặc đổi trạng thái feature map. |
| `internal/service/devimport` | A | F-06 import project → `internal/identity`; §17 phân biệt với import session F-16. |
| `internal/service/fsbrowser` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/hookprocess` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/importer` | A | Import project thuộc F-06 → `internal/identity`, không thuộc F-16. |
| `internal/service/linkpreview` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/panes` | B | Tiện ích terminal của shell. |
| `internal/service/report` | C | Hoãn tới P4/P5; lý do: có thể trùng QualityGate/Artifact. |
| `internal/service/sessionimport` | A | F-16 còn các importer được giữ → `internal/execution` (theo F-16 và lane execution). |
| `internal/service/settings` | A | §17 §4 gán settings → `internal/identity`. |
| `internal/service/shellagent` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/shellterm` | B | Tiện ích terminal của shell. |
| `internal/service/systemcheck` | B | Hạ tầng kiểm tra system cho F-19; feature map giữ tối thiểu hỗ trợ harness installation. |
| `internal/service/systeminstall` | B | F-19 giữ tối thiểu để cài harness; feature map ghi không có BC đích cần dời. |
| `internal/service/terminaltitle` | B | Tiện ích terminal của shell. |
| `internal/service/usage` | A | F-04 Budget → `internal/budget` ở P8; plan nói chưa dời hiện tại, bọc bằng ACL khi làm Budget. |

## Các mục cần quyết định

- **F-11:** `internal/service/automation`, `internal/service/cue` — giữ nguyên trạng, chờ chủ sản phẩm quyết. Không chỉnh code hoặc đổi trạng thái feature map.
- **`internal/service/report`:** hoãn tới P4/P5 vì có thể trùng QualityGate/Artifact.

Không dời package nào khi lập inventory. Các mục B ở lại substrate theo quyết định của chủ sản phẩm; F-11 và `service/report` là hai nhóm C còn lại.
