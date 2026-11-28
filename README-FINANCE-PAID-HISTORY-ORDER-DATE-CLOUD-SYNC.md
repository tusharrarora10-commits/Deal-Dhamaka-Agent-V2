# Finance Paid History, Order Date & Cloud Sync Update

## Changes
- Finance sub-navigation is now Payment queue → Paid history → Refunds.
- Paid history has a dedicated screen and keeps existing receipt grouping.
- Pending payment filter limits the Contact dropdown to contacts with pending payment rows.
- Payment upload supports optional `Order Date`; a downloadable CSV template is provided.
- Receipt image displays Order Date separately from Payment Date and Payment Time.
- Receipt template selector offers Modern Luxury, Clean Invoice and Deals by TA Signature.
- Receipt image sharing passes only the PNG file to the native share sheet; no chat text is prefilled.
- Shared Cloud adds an explicit “Sync local data to cloud now” action and starts sync after sign-in/session restore.

## WhatsApp image sharing limitation
Mobile browsers cannot programmatically force WhatsApp to a specific recipient and attach a local image in one operation. On iOS, the native share sheet can pass the receipt image without text; the user selects WhatsApp and the recipient. If the browser cannot share files, the app downloads the PNG and instructs the user to attach it manually. No text is inserted into the chat.

## Cloud sync behavior
- Existing devices marked as initialized publish local changes before enabling real-time sync.
- New devices pull the current workspace cloud data, merge local-only rows, then enable sync.
- The explicit local-to-cloud action upserts current local rows.
- Existing workspace reset action remains available.
- Existing app localStorage key and Supabase tables are unchanged.

## Important limitations
- This package does not access or test the live Supabase project.
- Supabase RLS must permit the configured user's workspace-scoped SELECT and UPSERT operations.
- Existing sync architecture does not propagate local deletions to cloud automatically; deletion synchronization requires a tombstone/soft-delete strategy or an explicit full workspace reset.
