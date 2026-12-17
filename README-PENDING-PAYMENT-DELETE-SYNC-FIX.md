# Pending payment deletion sync fix

The recording shows the delete confirmation, followed by the selected row briefly disappearing and then returning after cloud refresh.

Cause: local deletion marked the payment `Cancelled`, but cloud merging only protected `Paid` status. A stale cloud `Pending` copy could overwrite the local cancellation.

Fix:
- `Paid` remains authoritative and cannot be downgraded.
- `Cancelled` / `deletedAt` is now a monotonic tombstone and cannot be overwritten by stale `Pending` cloud data.
- A cancellation made on another device also propagates to this device.
- Locally edited pending rows are preserved until the normal cloud push publishes them.
- Paid rows remain protected; pending rows are cancelled and excluded from active pending totals/queue.

JavaScript syntax checks and ZIP integrity checks are included in the delivery process.
