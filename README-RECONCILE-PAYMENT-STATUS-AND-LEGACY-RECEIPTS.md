# Payment mismatch and legacy receipt recovery

## Fixes
- Both sign-in and restored-session startup now reconcile cloud records and start the sync service even when the device already has local records.
- A 12-second foreground polling fallback supplements Supabase Realtime; focus/visibility changes also trigger a refresh.
- Payment status merge is monotonic: if either copy of the same payment row is confirmed Paid, a stale Pending copy cannot downgrade it.
- Paid history/receipt grouping now resolves older paid rows by contact name when the historical contactId is absent or no longer matches a current contact.

## Important
The app code cannot repair a Supabase project where RLS prevents reads/writes or the tables are not in the `supabase_realtime` publication. Confirm all five tables (`dd_contacts`, `dd_products`, `dd_shares`, `dd_activity`, `dd_templates`) are enabled for Realtime and that the authenticated user has workspace-scoped SELECT/INSERT/UPDATE permissions.

## Safe verification
1. Export a payment register backup from both devices before deploying.
2. Deploy this exact build to hosting; clear/reload both devices so they run the same version.
3. Sign in on both devices and wait for the reconciliation status.
4. Compare Total imported, Pending amount/count, and Paid amount. Paid entries should not revert to Pending.
5. Check Finance > Paid history for older paid rows. Rows without contactId can now resolve by contact name.
6. Do not use Clear all payment data or destructive cloud reset to fix a count mismatch.

This package was syntax-checked but has not been connected to the live Supabase project. It does not merge independently re-imported duplicate payment rows with different IDs; those need a register-level reconciliation to avoid incorrectly combining legitimate repeat purchases.
