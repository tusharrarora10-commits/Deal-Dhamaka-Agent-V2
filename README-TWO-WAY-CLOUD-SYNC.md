# Two-way cloud sync update

## New Settings > Shared Cloud actions
- **Sync local data to cloud**: upserts all local contacts, products, shares, activity/payment records, app templates and WhatsApp templates. Existing cloud-only records are preserved; no cloud table is cleared.
- **Download / merge cloud data**: downloads workspace records into this browser. Existing local-only records are preserved, and the local-only records are queued for upload.
- **Automatic sync**: after the cloud has been seeded, an empty device downloads cloud data after login/session restore and starts the realtime subscription. Local changes continue to be uploaded.
- The destructive **Clear old cloud & sync this device** action remains separate and explicitly labelled destructive.

## Recommended rollout
1. Deploy this build to hosting and ensure both devices load the same new build.
2. On the device containing the correct/latest data, open Settings > Shared Cloud, sign in, download a backup, and press **Sync local data to cloud**. Wait for the success message and cloud counts.
3. On the other device, update/reload the app and sign in with the same account/workspace. If its local app data is empty, it downloads cloud data automatically. Otherwise choose **Download / merge cloud data**.
4. Confirm payment register counts and a test change on both devices.

This update does not clear cloud records. It uses the existing Supabase tables and workspace membership. It cannot be confirmed against the live Supabase project from this package alone. Existing database RLS policies and Realtime publication must permit the app's workspace-scoped reads/writes and postgres_changes subscriptions.
