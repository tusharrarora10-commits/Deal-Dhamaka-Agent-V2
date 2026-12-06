# Payment register cloud sync fix

Payment register rows are stored inside `dealDhamakaAgentV2.activity` as `dd_payment` activity records. The cloud bridge already syncs the activity collection to `dd_activity`.

This update:
- explicitly queues cloud sync when the same-tab `deal-dhamaka-data-updated` event fires (including payment import and payment status changes);
- keeps the existing local-first storage behavior;
- serializes overlapping realtime pulls so multiple rapid cloud events cannot run competing pull/merge passes;
- bumps the service-worker cache version.

No local data or cloud data is deleted by this code change. This ZIP has not been deployed or live-tested against the Supabase project. After deploying, reload the app fully, verify Finance rows on the source device, then confirm the matching payment register appears on the second device.
