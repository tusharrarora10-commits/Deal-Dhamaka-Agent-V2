# Receipt renderer correction

The receipt renderer now uses the approved full payment-summary artwork as its base image, preserving the approved logo/header, customer/date card styling, table heading, color palette, and illustrated footer. Dynamic payment data is drawn into the template's data regions.

Product rows and divider lines are created from the actual paid receipt entries. The Brand Count badge is positioned after the final product row, and the totals card and footer are moved down to prevent overlap for longer receipts.

The customer/contact pictogram, order date, payment date/time, product names, amounts, campaign support charges and net amount paid are drawn into their corresponding areas.

Validation: `node --check payments.js` passed. This environment does not run the app in iOS Safari, so a live iPhone preview still needs to be checked after deployment.
