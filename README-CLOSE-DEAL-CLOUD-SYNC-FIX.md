# Close Deal cloud-sync fix

## Observed issue
The screen recording shows the Active/Closed counts update immediately after selecting **Close Deal** (9 active / 79 closed becomes 8 active / 80 closed), then revert after a cloud refresh.

## Cause
`cloud-setup.js` merged cloud rows over local rows for products without checking whether the local product had changed since the last cloud baseline. The realtime/poll refresh could therefore replace a locally closed product with an older cloud copy before the debounced push completed.

## Change
Cloud merge now preserves any locally modified record (and local-only records) across all synced collections until the normal push publishes the local version. If the local record still matches its last cloud baseline, incoming cloud changes are accepted as before. This keeps edits from other devices flowing normally while preventing stale cloud data from undoing a just-closed deal.

The existing payment-specific Paid/Cancelled merge protections remain in place.

## Deploy and verify
1. Deploy this ZIP to the same hosting target.
2. Keep both devices on the updated build.
3. Close one active deal on device A.
4. Confirm the active/closed counts remain changed after a refresh and on device B.
5. Reopen the deal intentionally to confirm reopening still works.
