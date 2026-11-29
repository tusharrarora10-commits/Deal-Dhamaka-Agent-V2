# Import exported payment register CSV

Finance > Payments now has a separate "Restore from exported payment register CSV" option.
Use it for the 11-column CSV produced by Export payment register (CSV):
Contact Name, WhatsApp Number, UPI ID, Brand Name, Total Product Amount,
Campaign support Charges, Net Payable, Remarks, Status, Paid At, Imported At.

The importer restores Paid/Pending status, campaign support charge amount,
net payable, paid timestamp, imported timestamp, UPI ID and contact association.
It skips duplicate exported rows and reports duplicates/invalid rows/unmatched contacts.
The existing Excel/CSV new-payment upload remains available separately.
