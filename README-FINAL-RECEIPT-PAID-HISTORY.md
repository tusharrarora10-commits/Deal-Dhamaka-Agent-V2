# Final receipt and Paid History update

- Replaced the legacy dark receipt renderer with the supplied Deals by TA sage/ivory receipt style.
- The generated receipt uses the supplied logo crop, Brand / Product heading, order date, payment date and time, product-type doodle icons, compact Brand Count below the list, totals, campaign support charges and net amount paid.
- Order ID is not rendered.
- Receipt sharing passes only the PNG file to the native share sheet; no WhatsApp message text is attached. If native file sharing is unavailable, the PNG is downloaded and WhatsApp opens to the contact without a prefilled message so the user can attach the image.
- Added Finance > Paid History between Payment Queue and Refunds. Contacts are listed name-wise with paid totals; tapping a name expands receipt entries and the right-side chevron changes state. Each receipt can be opened/shared.
- Existing payment storage, localStorage key, payment rows and Supabase bridge are unchanged.
