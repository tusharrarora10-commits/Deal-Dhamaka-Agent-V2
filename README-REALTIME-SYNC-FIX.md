# Real-time cross-device sync fix

Changes:
- Every successful sign-in and restored session now merges cloud data and starts sync, even when the browser already has local records.
- Local-only rows are queued for upload after cloud merge.
- Supabase Realtime subscriptions are established for all configured workspace tables.
- A 12-second foreground polling fallback and focus/visibility refresh are enabled, so cross-device updates can still arrive if the Realtime websocket is unavailable.
- Pushes are serialized to avoid overlapping writes.
- Local data is retained; this update does not clear cloud or local storage.

Deployment and verification:
1. Deploy the entire updated app, including `cloud-setup.js` and `sw.js`.
2. Hard-refresh / close and reopen both devices so both run the same build.
3. On each device, confirm Settings > Shared Cloud reports cloud merge and active sync.
4. Add a clearly identifiable test contact on device A. It should appear on device B within about 12 seconds while B is open and online.
5. Edit that contact on B; the change should return to A within about 12 seconds.
6. If it still fails, run Settings > Shared Cloud > Diagnose and share the exact result. Also check Supabase Realtime publication includes dd_contacts, dd_products, dd_shares, dd_activity, dd_templates, and that RLS permits workspace member SELECT/INSERT/UPDATE.

Polling fallback is foreground-only; a closed/suspended mobile browser cannot sync until reopened.
