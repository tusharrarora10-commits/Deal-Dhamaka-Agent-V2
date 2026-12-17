# Amazon profile link persistence fix

## Symptom
An Amazon profile URL could appear immediately after editing a contact, then disappear after a short delay while cloud sync refreshed the local database.

## Root cause
The cloud refresh merged matching contact IDs by unconditionally replacing the local contact with the cloud payload. If a local contact edit happened shortly before a polling/realtime refresh, an older cloud snapshot could overwrite the unsynced local edit before it was uploaded.

## Fix
- During cloud merges, compare each local contact with the last known cloud baseline.
- If the local contact differs from that baseline, preserve the local edit for that merge.
- The existing cloud push then uploads the preserved contact record.
- If the local contact has not changed since the baseline, incoming cloud changes continue to be accepted normally.
- This applies to the complete contact record, so Amazon profile URL, UPI ID, category and other contact fields are not selectively dropped.

## Verification
- JavaScript syntax check passed for cloud-setup.js and app.js.
- Confirmed Amazon profile URL is collected from the contact form and saved in the existing `amazonProfileUrl` field.
