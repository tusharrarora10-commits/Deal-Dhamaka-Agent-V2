# Finance paid history, receipt sharing, order dates and cloud sync

## Included
- Finance sub-navigation now has Payment queue, Paid history, and Refunds in that order.
- Paid history lists consolidated paid receipts and supports recipient, brand, and payment-date filters.
- Receipt sharing prepares a PNG, downloads it, and opens the saved recipient's WhatsApp chat using the saved phone number with no prefilled text. Attach the downloaded PNG in WhatsApp; iOS/browser websites cannot silently attach an image to a specific WhatsApp chat.
- Three receipt designs: Classic Champagne, Clean Ledger, and Signature Gradient. The selection is saved locally.
- Receipt images show order date, payment date, and payment time.
- Payment CSV template download includes Contact Name, Brand Name, Pending Amount, Order Date, and Remarks. Import accepts Order Date and exports it in the payment register.
- Supabase sign-in and restored sessions now perform a local-first initial reconciliation, upload local-only or locally updated records, and start real-time workspace sync. Cloud-only records are merged onto the device; for matching IDs, local records win during the initial sign-in. Later realtime changes are pulled from cloud.

## Important cloud behavior
- No automatic cloud wipe is performed during sign-in.
- The existing explicit "Clear old cloud & sync this device" action remains available for a deliberate destructive reset.
- Sync covers the existing app tables (contacts, products, shares, activity/payment records, and WhatsApp templates).
- Real-time sync requires the Supabase tables to be included in Realtime publication and the signed-in user to have the appropriate workspace RLS permissions.
- Browser local storage is scoped to the browser origin/profile. Installing as a home-screen web app and using Safari may use different storage contexts depending on iOS configuration.
