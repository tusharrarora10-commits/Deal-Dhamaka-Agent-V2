# Payment import deduplication, clear data, and order dates

- Imports now skip duplicates against existing payment rows and within the same uploaded file.
- Duplicate identity is normalized Contact Name + Brand Name + Amount (to paise) + Order Date.
- Import status reports newly imported rows, imported amount, duplicate count, invalid row count, and unmatched contacts.
- Payment upload template download includes Contact Name, Brand Name, Pending Amount, Order Date, Remarks.
- Order Date is imported and included in payment register CSV export.
- Receipt image displays Order Date separately from Payment Date and Payment Time.
- Clear all payment data removes only dd_payment activity rows; this clears pending amounts, paid amounts, payment history and receipt records, while leaving contacts, products, and other activity untouched. It requires confirmation.
