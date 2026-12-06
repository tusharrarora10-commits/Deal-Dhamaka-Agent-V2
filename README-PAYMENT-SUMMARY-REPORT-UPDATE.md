# Payment summary report update

Implemented from the supplied reference screenshots:

1. The payment receipt image uses the navy background, double gold frame, Deals by TA heading/logo, contact details, itemized brand/amount table, brand count, product amount, campaign support charges, net paid total and footer.
2. The report now displays **Order Date**, **Payment Date**, and **Payment Time** as separate fields. If entries in a receipt batch have different order dates, it says “Multiple order dates”; if no order date was imported, it says “Not recorded”.
3. The most recent paid receipt for each contact is displayed directly below the payment queue with item details, order date, amounts, charges and a View / share action.
4. The Payment summary section includes the Total imported (Excel) tile. Its value is the gross sum of all payment rows currently in the register (pending + paid).

Only the payment summary receipt/report and related payment queue receipt summary are styled by these changes. Other app areas are not redesigned.

Validation: `node --check` passed for payments.js, app.js and cloud-setup.js. ZIP integrity was checked. The package has not been deployed to the live hosting; test the report and native share flow after deployment.
