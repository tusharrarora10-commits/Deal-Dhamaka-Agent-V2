# Recipient Activity, History Deletion, and Sync Reliability Fixes

## 1. History deletions no longer return in Recipient Activity
History deletion previously removed a share only from this device's `shares` array. The cloud bridge did not propagate removed rows, so a later cloud pull could re-add them and inflate the Recipient Activity / Not Marked Ordered counts.

Changes:
- Individual History deletion and Clear History now write a durable `dd_share_deleted` marker to the app's already-synced activity collection before removing the share.
- Cloud merge applies these markers after all tables have been pulled, so a marker is honored even when the shares table is loaded before the activity table.
- Local deletion markers survive offline periods and are carried to other devices through the existing activity sync.
- The cloud push deletes the corresponding share row; other devices also remove unchanged copies when the cloud row is gone.
- Recipient Activity refreshes immediately after local History deletion and after cloud data refreshes.

## 2. General cloud merge reliability
- Locally modified records are protected from stale cloud snapshots until the local update has been published. This includes product `dealStatus` changes (Close/Reopen Deal) and contact edits.
- Cloud-side deletions are reconciled to devices without overwriting a concurrent local edit.
- Existing payment Paid/Cancelled protections are retained.

## 3. Files reviewed and validation
- All 18 JavaScript files pass `node --check`.
- All JSON files parse successfully.
- Every local JavaScript file referenced by `index.html` exists in the package.
- ZIP archive integrity is checked after packaging.

## 4. Deployment and verification
Deploy the same updated build to every device using this shared workspace.

Recommended checks:
1. Delete one unneeded share row from History. Confirm it disappears from Recipient Activity and Not Marked Ordered decreases by one.
2. Reload the app and revisit Recipient Activity. Confirm the row does not return.
3. Open the app on the second device and confirm the deleted row is also absent.
4. Use Clear History only if you intend to remove every share-history row.
5. Close one active deal and refresh; confirm the Closed status persists and reaches the other device.

The package is statically validated. Live Supabase behavior still depends on the deployed app version, workspace permissions, and network connection.
