# Payment queue manual cancellation and pending-contact filter

## Manual deletion
- Pending payment rows now have a Delete action.
- Deletion requires confirmation.
- The row is retained as a `Cancelled` tombstone instead of being physically removed. The cloud bridge currently syncs row upserts, not hard-delete operations; retaining the tombstone ensures the cancellation syncs to other devices and prevents an old Pending copy from reappearing.
- Cancelled rows are hidden from the active payment queue and excluded from pending amount, pending count, net payable, unmatched count and campaign-charge calculations.
- The Total imported (Excel) tile retains the original imported register total.
- Paid rows are protected; use the existing refund workflow for paid/cancelled orders.

## Contact filter
- In Pending mode, the Contact dropdown contains only contacts with active pending rows.
- In Paid mode, it contains only contacts with paid rows.
- In All/Unmatched modes, it uses the corresponding active rows.
- The All contacts option remains available within the selected status filter.
- A selected contact is cleared automatically if they no longer qualify after a status change or cancellation.
