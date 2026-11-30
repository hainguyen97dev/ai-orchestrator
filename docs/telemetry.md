# Local telemetry

AO records operational events locally in SQLite. The daemon uses `LocalSQLiteSink` to write enabled events to the `telemetry_event` table; it does not send telemetry to PostHog or Sentry. The Electron renderer does not export telemetry to a remote service.

Local event recording is off by default. Set `AO_TELEMETRY_EVENTS=on` to enable it; events then stay on the machine in AO's SQLite database and are pruned after `AO_TELEMETRY_RETENTION` (default 30 days). Nothing is sent to a remote service either way.

The `ao.app.installed` event was removed together with Identity. The usage counters in the store (messages sent, worker PRs) are no longer recorded, because they existed only to feed the remote export.
