# Read-only browser check: current deployment / editor baseline (not a PR15 acceptance test)

## Status right now
- The browser run is blocked by this chat's plan mode, which stops any command that saves screenshots or notes. That's a one-time block from this mode, not a missing access right. Nothing was opened in the browser yet.
- Policy name, read-only query:
  - Exact `quote_ident(policyname)` is `"flex_match_attendance self or organizer insert"`, database `postgres`, which is this project's own connected database.
  - The correction is right. My earlier reading dropped the `flex_match_attendance` prefix.
  - No owner decision is needed.
- Nothing was changed: no app code, no SQL writes, no order changes, no user changes.

## What runs once approved (a single attempt, read-only)
One Playwright script at 1280px against the editor preview (localhost:8080). It uses the owner session already loaded here and never prints it.

1. Open `/admin/orders`. Check whether the owner really has admin access, going by what loads, not an assumption. Screenshot: `1_orders.png`.
2. Type `198b5947` into the search box and screenshot the results (`2_search.png`). Click **View**. If there is no View link, open the order's own page directly and say so in the results.
3. On the order page, screenshot (`3_order.png`) and record:
   - Order: the reference, customer, the MYR 81.10 total and the sandbox status.
   - Items: each item, its size/colour, and whether it's a physical or pre-order product.
   - Delivery and payment: the address section and the payment reference.
   - History and tracking: the timeline and the tracking fields.
   - Available actions: the button labels an operator can see. Only the labels are listed. No button is clicked: not Packed, Shipped, Delivered, Cancel or Refund, nor any other change.
4. Open `/admin/support` and screenshot the inbox list (`4_support.png`). Check the list text for the **E2E Tester 20260924** label. I won't open any conversation, so no customer message is read or marked as read.
5. Read `/version.json` from the page. Record every server request that failed or didn't succeed normally (anything outside the 200s).
6. Screenshots are saved to `/tmp/browser/ro/`, a scratch folder outside the project. No project files change.

## What the results will say
- Every result is labelled CURRENT-DEPLOYMENT/EDITOR-BASELINE.
- The build identity is reported as unknown when the version file says `build: "unknown"`.
- If a page won't load, the report gives the exact blocker and stops there. No retry.
- The report confirms no app, SQL or order change was made.
