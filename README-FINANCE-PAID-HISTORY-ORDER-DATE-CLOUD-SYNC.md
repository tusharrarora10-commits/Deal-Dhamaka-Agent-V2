# Finance paid history, order dates, image-only receipts and cloud sync

## Changes
- Added Finance sub-navigation: Payment queue / Paid history / Refunds.
- Paid receipts now live in their own Paid history page.
- Payment Excel import accepts an `Order Date` column (DD-MM-YYYY or YYYY-MM-DD).
- Payment register CSV export includes Order Date.
- Receipt images show Order Date, Payment Date and Payment Time.
- Added three receipt designs: Classic Luxury, Modern Minimal and Campaign Bold.
- Receipt share passes the image file only to the iOS share sheet; no chat caption/text is prefilled.
- When a user signs in or their session is restored, the app checks the workspace:
  - If cloud is empty, it publishes the local data and starts realtime sync.
  - If cloud already contains records, it loads that shared dataset onto this device and starts realtime sync.
- Local changes continue to be pushed to Supabase through the existing storage bridge.

## Important cloud behavior
The existing explicit **Clear old cloud & sync this device** reset remains available in Settings. It is workspace-wide and destructive. Use it only after taking a local backup and confirming the device contains the intended master data. After reset, other devices should sign in using this updated build; on login, the cloud dataset is loaded as the shared source of truth rather than merging stale local-only rows.

## Excel template
Required columns: `Contact Name`, `Brand Name`, `Pending Amount`, `Order Date`.
Optional: `Remarks`.
