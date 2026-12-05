# Continuous local ↔ cloud sync

## One-time setup (use the device with the correct/latest local data)
1. Deploy this updated app build.
2. Sign in to the intended Supabase workspace.
3. Download a local backup.
4. Choose **Clear old cloud & sync this device** and confirm both warnings.
5. Keep the app online until cloud counts are verified and the real-time subscription reports that it is listening.

This reset is destructive to the signed-in workspace's five cloud tables. It does not erase localStorage. It must be run only once from the device containing the authoritative local data.

## Other devices
Deploy the same updated build on every device, then sign in with an account in the same workspace. When cloud rows exist, the app automatically replaces the device's synced data with the cloud dataset, starts real-time subscriptions, and enables automatic uploads of local edits. Do not run the reset on secondary devices.

## Sync behaviour
- Contacts, products, shares, activity and both template collections are synced.
- Local inserts and edits are upserted to Supabase after a short debounce.
- Local deletions are propagated for records present in the last confirmed cloud baseline.
- Cloud changes are pulled through Supabase Realtime and update the active app view.
- Login session persists in browser local storage.
- No service-role/secret key is used in the browser.

## Important limitations / checks
- This build has not been connected to or live-tested against the production Supabase project from this environment.
- Supabase tables, RLS policies, workspace membership and Realtime publication must be configured correctly. RLS must permit SELECT, INSERT, UPDATE and DELETE for workspace members.
- Keep devices online while making changes. Concurrent edits to the same record use last-write-wins behaviour.
- Take a backup before the one-time cloud reset. If the reset fails midway, local data remains on the primary device, but cloud may be partially cleared; do not sign in other devices until the reset is retried and verified.
- Deploy this exact build to all devices; older cached builds may not implement the same sync behaviour.
