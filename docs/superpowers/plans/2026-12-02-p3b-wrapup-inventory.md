---
status: inventory
date: 2026-12-02
---

# P3b wrap-up: inventory packages còn trong adapters và service

Đối chiếu chỉ đọc trên `main` tại `d5fd690347`, sau khi merge 4d. Nguồn đối chiếu:

- Thiết kế đã duyệt: §5.5 (phase), §6 (lane và ranh giới sở hữu).
- `docs/fork/ddd-spec/17-feature-code-map.md`: §2–§5 (feature, package map, phần chưa gán, thứ tự dời).
- Cấu trúc hiện tại: `go list ./internal/adapters/... ./internal/service/...` trong `backend/`.

Phân loại: **A** = tài liệu chỉ rõ đích; **B** = được giữ ở substrate/hạ tầng dùng chung; **C** = tài liệu chưa xác định đích/owner, cần chủ sản phẩm quyết. “A” ghi đích theo plan, không có nghĩa phải dời trong lượt wrap-up. F-11 giữ nguyên trạng chờ quyết định; không package nào trong inventory này tự động được duyệt dời.

## `backend/internal/adapters/*`

| Package hiện tại | Phân loại | Đích / căn cứ |
|---|---|---|
| `internal/adapters` | C | Package registry gốc; §17 không chỉ rõ owner/đích. |
| `internal/adapters/agent/activitydispatch` | C | Dispatch hoạt động; không được nêu riêng trong §17 hoặc §6. |
| `internal/adapters/agent/activitystate` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/agentbase` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/authprobe` | C | Dính auth/provider nhưng §17 không gán package này cho F-03 hay đích cụ thể. |
| `internal/adapters/agent/binaryutil` | C | Tiện ích binary; không có mapping package cụ thể. |
| `internal/adapters/agent/fake` | C | Fake adapter/test support; không có mapping package cụ thể. |
| `internal/adapters/agent/hooksjson` | C | JSON cho harness hooks; §17 không nêu đích riêng. |
| `internal/adapters/agent/hookutil` | B | Shared substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/importcopy` | C | Tiện ích copy khi import; không có mapping package cụ thể. |
| `internal/adapters/agent/modelcatalog` | C | Có thể liên quan F-03 Provider, nhưng §17 không gán package/đích cụ thể. |
| `internal/adapters/agent/nativeconfig` | C | Cấu hình native theo harness; không có mapping package cụ thể. |
| `internal/adapters/agent/providerenv` | C | Có thể liên quan F-03 Provider, nhưng §17 không gán package/đích cụ thể. |
| `internal/adapters/agent/registry` | B | Registry dùng chung; được nêu ở ghi chú F-02 sau 4d. |
| `internal/adapters/agent/terminalui` | C | UI terminal cho agent; §17 không chỉ rõ owner/đích. |
| `internal/adapters/chatdriver/acp` | B | Shared ACP substrate; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/chatdriver/backgroundtasks` | C | Hỗ trợ chat background task; không có mapping package cụ thể. |
| `internal/adapters/chatdriver/citation` | C | Hỗ trợ citation; không có mapping package cụ thể. |
| `internal/adapters/chatdriver/commanddetail` | C | Chi tiết command của chat driver; không có mapping package cụ thể. |
| `internal/adapters/chatdriver/nativeacp` | C | Native ACP driver dùng chung; §17 không xác định đây là integration hay substrate. |
| `internal/adapters/chatdriver/persistenthost` | B | Shared ACP host; được nêu rõ ở ghi chú F-02 sau 4d. |
| `internal/adapters/chatdriver/processenv` | C | Môi trường process chat driver; không có mapping package cụ thể. |
| `internal/adapters/chatdriver/registry` | C | Registry chat driver; §17 chỉ ghi “registry” chung, chưa xác định package này. |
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
| `internal/service/automation` | C | F-11 đang chờ chủ sản phẩm quyết giữ Scheduling hay cắt; không đổi trạng thái. |
| `internal/service/awake` | B | Awake desktop được giữ sau quyết định F-13; không phải chức năng remote/mobile. |
| `internal/service/awake/native` | B | Native support cho desktop Awake theo F-13. |
| `internal/service/chat` | B | Service chat dùng chung; ghi chú F-02 sau 4d giữ trong AO substrate. |
| `internal/service/cue` | C | F-11 đang chờ chủ sản phẩm quyết; không đổi trạng thái. |
| `internal/service/devimport` | A | F-06 import project → `internal/identity`; §17 phân biệt với import session F-16. |
| `internal/service/fsbrowser` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/hookprocess` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/importer` | A | Import project thuộc F-06 → `internal/identity`, không thuộc F-16. |
| `internal/service/linkpreview` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/panes` | C | Quản lý pane; §17 và §6 chưa nêu owner/đích cụ thể. |
| `internal/service/report` | C | §17 §4 ghi chờ làm rõ khả năng trùng QualityGate/Artifact; cần quyết định owner/scope. |
| `internal/service/sessionimport` | A | F-16 còn các importer được giữ → `internal/execution` (theo F-16 và lane execution). |
| `internal/service/settings` | A | §17 §4 gán settings → `internal/identity`. |
| `internal/service/shellagent` | B | Tiện ích chat được §17 §4 giữ trong F-02; không yêu cầu dời package. |
| `internal/service/shellterm` | C | Terminal service; chưa có mapping package riêng trong §17/§6. |
| `internal/service/systemcheck` | B | Hạ tầng kiểm tra system cho F-19; feature map giữ tối thiểu hỗ trợ harness installation. |
| `internal/service/systeminstall` | B | F-19 giữ tối thiểu để cài harness; feature map ghi không có BC đích cần dời. |
| `internal/service/terminaltitle` | C | Terminal title service; chưa có mapping package riêng trong §17/§6. |
| `internal/service/usage` | A | F-04 Budget → `internal/budget` ở P8; plan nói chưa dời hiện tại, bọc bằng ACL khi làm Budget. |

## Các mục cần quyết định

- **F-11:** `internal/service/automation`, `internal/service/cue` — chờ chủ sản phẩm quyết giữ Scheduling hay cắt. Không chỉnh code trong lượt này.
- **Các mục C khác:** packages được đánh dấu C trong hai bảng. Đặc biệt cần chốt owner/đích cho registry gốc, adapter auth/model catalog/native config, chatdriver helpers, `panes`, `report`, `shellterm`, và `terminaltitle` trước khi lập plan dời.

Không dời package nào khi lập inventory. Đây là bản đối chiếu và câu hỏi quyết định, không phải phê duyệt dời.
