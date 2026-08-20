import fs from 'fs';
const pid = '889b0e3a-12c8-45c0-8df1-c92072318442';
const tests = [
  ['Guest: /store loads with CollectionPage + products','Verify anon store browsing - no crash after env hotfix','p0', [
    ['action','Navigate to https://ilwirsports.app/store as anon guest (no auth)'],
    ['action','Wait for Storefront to render - products, prices, Add to cart buttons'],
    ['assertion','Assert page does NOT show "This page didn\'t load" or Missing Supabase error'],
    ['assertion','Assert CollectionPage JSON-LD present and at least one product card visible'],
  ]],
  ['Guest: /product/ilwir-home-kit renders Product JSON-LD','PDP SEO and variant picker','p0', [
    ['action','Navigate to https://ilwirsports.app/product/ilwir-home-kit'],
    ['action','Wait for ProductDetail to load - title, images, size selector, price'],
    ['assertion','Assert Product + BreadcrumbList JSON-LD in document head'],
    ['assertion','Assert size buttons have aria-pressed and kit tier buttons render'],
  ]],
  ['Guest: add to cart increments badge','Core commerce loop','p0', [
    ['action','On /store, click Add to cart on first available variant (size M if present)'],
    ['action','Wait for cart badge / cart count to update'],
    ['assertion','Assert cart count shows 1 and mini-cart or /cart lists the item with correct title and price'],
  ]],
  ['Guest: /cart shows items, subtotal, delivery','Cart integrity','p0', [
    ['action','Add one item to cart, then navigate to https://ilwirsports.app/cart'],
    ['action','Observe cart list, subtotal, delivery row, GWP progress, free-ship bar'],
    ['assertion','Assert item title matches store, subtotal formatted MYR, delivery shows calculated or RM amount, no console error'],
  ]],
  ['Guest: quantity +/- in cart updates totals','Quantity controls a11y + math','p1', [
    ['action','On /cart with 1 item, locate quantity - and + buttons (aria-label Decrease/Increase)'],
    ['action','Click + once, wait for subtotal to increase, then click - to return to 1'],
    ['assertion','Assert subtotal returns to original, aria-labels present, no NaN totals'],
  ]],
  ['Guest: free-ship progress bar thresholds','MY free-shipping UX','p1', [
    ['action','On /cart observe FreeShipBar - remaining amount and progress fill'],
    ['action','Add another item to cross threshold if needed'],
    ['assertion','Assert progress bar updates, text changes to free delivery when threshold met or shows amountToGo accurately'],
  ]],
  ['Guest: checkout form validation - empty submit','Fail-closed validation','p1', [
    ['action','Navigate to https://ilwirsports.app/checkout/guest with items in cart'],
    ['action','Clear required fields (name, phone, email, address) and click Pay/Submit'],
    ['assertion','Assert validation errors show, no order created, no navigation to success'],
  ]],
  ['Guest: checkout success shows OrderConfirmation','Post-purchase SEO + receipt','p1', [
    ['action','Complete a valid guest checkout with sandbox HitPay or observe success mock'],
    ['assertion','Assert /checkout/success shows confirmation, OrderConfirmation JSON-LD present, noindex meta'],
  ]],
  ['Guest: wishlist add and remove persists','Wishlist flow','p1', [
    ['action','On product page click wishlist heart/button (aria-label wishlist)'],
    ['action','Navigate to /wishlist/manage and verify item appears, then remove it'],
    ['assertion','Assert add shows filled state, manage page lists item, remove clears it gracefully'],
  ]],
  ['Authed Free tier: no discount teaser','Member pricing Free','p1', [
    ['action','Sign in as Free tier seeded account (or observe pricing when tier=free)'],
    ['action','Add item to cart and view cart/checkout member savings row'],
    ['assertion','Assert member discount 0% - no member savings row or shows 0, teaser suggests Plus/Pro upgrade'],
  ]],
  ['Authed Pro tier: 5% member discount in cart','Pro perk','p1', [
    ['action','Sign in as Pro tier (5% off) and add item to cart'],
    ['action','Check cart member savings and checkout summary percent row (effectiveSource=member)'],
    ['assertion','Assert memberSavedCents = 5% of fixedSubtotal, total reduced correctly, no double-count with reward'],
  ]],
  ['Authed Elite tier: 10% + free delivery','Elite perk','p0', [
    ['action','Sign in as Elite tier (10% + free shipping) and add item'],
    ['action','Verify cart shows 10% savings and Delivery = Free (eliteGetsFreeShipping true)'],
    ['assertion','Assert elite gives 10% off and baseShipping irrelevant, free-ship bar shows free'],
  ]],
  ['Promo: valid percent code applies once','Reward percent','p0', [
    ['action','As member, apply valid percent code (e.g., ILWIR10) in checkout promo field'],
    ['action','Observe summary - one percent row, effectiveSource=reward when reward beats member'],
    ['assertion','Assert percentDiscountCents applied, total reduced, re-applying is idempotent'],
  ]],
  ['Promo: invalid code shows error','Reward validation','p1', [
    ['action','In checkout promo input type random code TSTBOT999 and submit'],
    ['action','Wait for validation response'],
    ['assertion','Assert error toast or inline not recognised message, total unchanged, no crash'],
  ]],
  ['Promo: fixed amount MYR20 off','Reward fixed amount','p1', [
    ['action','Apply fixed-amount code (RM20 off) in checkout'],
    ['action','Check summary - rewardAmountAppliedCents row, member percent suppressed'],
    ['assertion','Assert total = fixedSubtotal -20 + shipping (if not free), capped at productTotal'],
  ]],
  ['Promo: free-shipping code','Reward free ship','p1', [
    ['action','Apply free-shipping reward code in checkout'],
    ['action','Observe Delivery row'],
    ['assertion','Assert Delivery shows Free (RM0) even below threshold, rewardFreeShipping true'],
  ]],
  ['Digital: XP Boost skips shipping address','power_up kind','p0', [
    ['action','Add digital product_kind=power_up (XP Boost) to cart, go to checkout'],
    ['action','Inspect address fields - should only need name+phone'],
    ['assertion','Assert all_digital true skips delivery section, no delivery fee'],
  ]],
  ['Physical: requires address + country delivery','Physical fulfillment','p0', [
    ['action','Add physical Home Kit to cart, go to checkout, select country MY/SG/INTL'],
    ['action','Verify delivery fee per store-shipping.ts (MY 10, SG/BN 20, INTL 50 estimates)'],
    ['assertion','Assert country select exists, delivery fee matches resolveShippingRegion, address required'],
  ]],
  ['Country-aware delivery: MY/SG/INTL regions','store-shipping.ts','p1', [
    ['action','In checkout change country dropdown: MY -> SG -> INTL, observe delivery fee each time'],
    ['assertion','Assert fee changes per region, freeAbove threshold respected'],
  ]],
  ['Admin: /admin/orders list shows cards + badges','Tap-to-navigate','p0', [
    ['action','Sign in as admin/staff, navigate to https://ilwirsports.app/admin/orders'],
    ['action','Wait for order list - cards with status badge colors, waLink, tap target'],
    ['assertion','Assert cards render, status colors for pending/paid/shipped/delivered/cancelled, no inline dropdown'],
  ]],
  ['Admin: /admin/orders/:id shows all sections','Detail page','p0', [
    ['action','Click first order card to open detail, wait for getOrderDetailAdmin data'],
    ['assertion','Assert sections: status badge, timeline, customer, items, payments, notes, actions'],
  ]],
  ['Admin: add internal note persists','addOrderNote','p1', [
    ['action','On order detail, add note text via textarea + submit, wait for mutation'],
    ['assertion','Assert note appears in timeline/notes with author and timestamp'],
  ]],
  ['Admin: confirm payment status flow','updatePaymentStatus','p1', [
    ['action','On pending_review order, trigger confirm payment (mark paid) if button present'],
    ['assertion','Assert payment_status changes to succeeded/paid, timeline updates'],
  ]],
  ['Admin: mark shipped with tracking','updateOrderStatus shipped','p1', [
    ['action','On paid/packed order, click Mark Shipped, enter tracking number, submit'],
    ['assertion','Assert status becomes shipped, tracking visible, timeline shows shipped event'],
  ]],
  ['Cart empty state CTA','Empty UX','p2', [
    ['action','Clear cart (remove all items) and view /cart'],
    ['assertion','Assert data-testid=cart-empty, empty message, CTA button to /store, no crash'],
  ]],
  ['Product size selector aria-pressed toggles','A11y toggle','p1', [
    ['action','On PDP click different size buttons (XS, M, XL) sequentially'],
    ['assertion','Assert clicked button has aria-pressed=true, others false, variantId updates'],
  ]],
  ['Product kit tier selector aria-pressed','Tier buttons','p1', [
    ['action','On PDP click kit tier buttons (Signal/Match/Complete)'],
    ['assertion','Assert active tier has aria-pressed=true, data-tier matches package code'],
  ]],
  ['Checkout payment method aria-pressed','Payment toggle','p1', [
    ['action','On checkout toggle payment methods (DuitNow vs HitPay/Card)'],
    ['assertion','Assert active button aria-pressed=true, correct method highlighted'],
  ]],
  ['SEO: sitemap + robots + canonical + OG','Indexation','p1', [
    ['action','Fetch /sitemap.xml, /robots.txt, and inspect /store head and /product head'],
    ['assertion','Assert sitemap lists store/product, robots allows store, canonical https://ilwirsports.app/store, og:title present'],
  ]],
  ['Performance: LCP <2.5s, no CLS, fast TTI','Web Vitals','p1', [
    ['action','Navigate to /store and /product, measure LCP, CLS, TTI via performance observer'],
    ['assertion','Assert LCP < 2500ms on store, CLS <0.1, no long tasks >200ms, no layout shift on cart update'],
  ]],
  ['A11y: keyboard nav + axe no critical','WCAG 2.1 AA','p0', [
    ['action','Tab through /store -> product -> cart -> checkout, check focus ring, skip links, aria labels'],
    ['action','Run axe or manual check: alt text, aria-pressed, aria-label on qty, region landmark'],
    ['assertion','Assert no critical violations, all interactive elements reachable by keyboard'],
  ]],
  ['Security: no secrets in client, webhook HMAC','Supply chain','p0', [
    ['action','Inspect page source/bundle for SUPABASE_SERVICE_ROLE_KEY (should be absent), check webhook uses timingSafeEqual'],
    ['assertion','Assert service_role not in client bundle, webhook uses HMAC timing-safe'],
  ]],
];

const out = tests.map(([name, desc, pri, steps]) => JSON.stringify({
  projectId: pid,
  type: 'frontend',
  name,
  description: desc,
  priority: pri,
  planSteps: steps.map(([type, description]) => ({type, description}))
}));

fs.writeFileSync('testsprite-30plus.jsonl', out.join('\n'), 'utf8');
console.log(`wrote ${out.length} tests`);
