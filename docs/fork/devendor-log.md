# De-vendor log

Tracking hoặc sign-in của nhà phát hành gặp trong lúc làm task nhưng nằm ngoài phạm vi task đó (quy tắc De-vendor trong [README](./README.md)). Lane L1 (P3b) xử lý theo bảng này. Mỗi dòng một chỗ; xử lý xong thì ghi PR vào cột đề xuất.

| file:line | cái gì | gửi đi đâu | đề xuất |
|---|---|---|---|
| `backend/e2e/smoke_stub_test.go` | Smoke P3a dùng harness `opencode` (shim + fake ACP), không phải tracking | — | Khi L1 thu hẹp harness về Claude + Codex: giữ `opencode` cho test hoặc chuyển smoke sang fake Codex **trước** khi cắt |
| L1 F-17 (2026-11-30) | PostHog và Sentry đã gỡ khỏi app; telemetry local vẫn ghi SQLite | — | Đã xử lý trong L1 F-17 |
| `backend/integrations/claude/claudecode/local_credential.go:128` | Đọc setup token cũ do AO Cloud lưu trên đĩa để chạy Claude khi chưa có credential ưu tiên hơn | Claude Code local qua `CLAUDE_CODE_OAUTH_TOKEN` | Kiểm tra tương thích dữ liệu credential cũ trong task riêng |
