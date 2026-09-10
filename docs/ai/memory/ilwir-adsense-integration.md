---
name: ilwir-adsense-integration
description: "Google AdSense integration state + the real root cause of the rejection + the fix (2026-07-02)"
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR Google AdSense — state + root-cause fix (2026-07-02)

## What already exists (do NOT rebuild — extend/reuse)
- `src/components/ads/AdSenseLoader.tsx` — real, working script loader for `ca-pub-8601180242474373`, consent-gated (`ilwir.ads_consent` localStorage), mounted once in `__root.tsx:517`. Sets `window.__ilwirAdsBlocked=true` + fires `ilwir:ads-failed` on load failure.
- `src/routes/settings.adsense-review.tsx` — a full review-tracker UI: status tracker, ads.txt editor/verifier, route-by-route scanner, apex-vs-www host check, rendered-HTML meta-tag checker, request-review day-counter with the exact expected windows (24-48h crawl, 7-day typical decision, 2-4 week max). **Use this tool to verify before resubmitting.**
- `src/routes/settings.ads-debug.tsx` — script status/consent debugger + verification checklist.
- **Separate system, don't confuse the two**: `src/components/play/PlaySponsorSection.tsx` + `admin.sponsors.tsx` "Play Page" tab use **Adsterra** (a different ad network) only on the `/play` route — unrelated to Google AdSense. (This is also where the CRITICAL missing-role-check finding from the admin audit lives — see [[ilwir-admin-audit-2026-07-02]].)
- What did NOT exist: an actual `<ins class="adsbygoogle">` ad-unit component anywhere. The loader only loads the script; nothing renders a real ad slot. Fixed in the prompt below.

## ROOT CAUSE of the AdSense rejection (found by reading the actual auth-guard code)
`src/routes/_tabs.tsx` (the layout wrapping the home page `/` plus sessions/discover/clubs/profile/store) has a `beforeLoad` guard that redirects to `/login` unless a live or "optimistic" (previously-logged-in) session exists. The guard explicitly skips itself during SSR (`if (typeof window === "undefined") return`) — so the very first server-rendered HTML looks fine. But TanStack Router re-evaluates `beforeLoad` client-side after hydration too, and Google's crawler renders JS (evergreen headless Chromium) before evaluating a page's content. A fresh crawler visit has no cookies → no live/optimistic user → gets bounced to `/login` post-hydration, even though `getHomeFeed` (`home.functions.ts:81`, comment at line 72) was *specifically* hardened to degrade gracefully for guests and return real public content with HTTP 200. The homepage's own data layer is guest-safe; the routing layer around it isn't.
This matches, almost exactly, the rejection reasons Google gave: "insufficient content"/"site under construction" and "site navigation issues... pages behind a login or restricted access."

## Fix (bundled into one Lovable prompt, delivered 2026-07-02)
1. Add a path exemption in `_tabs.tsx`'s `beforeLoad` so `/` (home) never redirects guests — scoped narrowly to just the homepage to avoid touching other routes' assumptions.
2. Add a real AdSense `<ins class="adsbygoogle">` ad unit, mounted ONCE in `__root.tsx` right before `SiteFooterLinks` (the existing sitewide "Explore the network" footer, already rendered on every route for SEO reasons per its own code comment at `__root.tsx:615-620`) — this is the exact placement the user circled in a screenshot (bottom of home page, right after the 5-pillars section, before the footer link pills). One insertion point = ad appears at the end of every normal page. Gated on the same `!hideBottomNav` flag as `<BottomNav/>` so it's skipped on full-screen chat/DM/Arena surfaces.
3. Ad slot ID is a placeholder (`REPLACE_WITH_REAL_SLOT_ID`) until the AdSense account is approved and a real display-ad unit is created in the dashboard — blank `<ins>` is expected/normal pre-approval, not an error.

## ✅ SHIPPED 2026-07-02 (confirmed via Lovable reply)
- `_tabs.tsx` beforeLoad now exempts exactly `location.pathname === "/"` from the guest→login redirect (both the beforeLoad guard and the client-side goLogin effect check this) — every other route unchanged.
- `src/components/ads/AdSlot.tsx` created — premium-styled card (rounded-16, subtle border/bg matching PlaySponsorSection's pattern, "Advertisement" label in Space Grotesk/gold-tinted), reuses `getAdsConsent()`, single-push guard, checks `window.__ilwirAdsBlocked`. Mounted globally in `__root.tsx` before `SiteFooterLinks` (gated `!hideBottomNav`) AND a second dedicated instance inside `play.tsx` right after `<PlaySponsorSection/>` (the "most important" page per the user). Slot ID is still the literal placeholder `REPLACE_WITH_REAL_SLOT_ID` — swap only after AdSense approval + creating a real Display ad unit.
- Bonus (not asked, good proactive add): AdSlot now shows a soft ILWIR house-message card instead of an empty gap when consent is denied or an ad blocker is detected, plus a `?adDebug=1`/`window.__ilwirAdDebug`/localStorage debug toggle to confirm both mount points independently.
- Bonus: new `/admin/play-page-audit` route lists `play_page.config.update`/`play_page.sponsor.update` rows from `admin_audit_log` + an "Access Verification checklist" — **this appears to be progress on the separate CRITICAL finding from [[ilwir-admin-audit-2026-07-02]] (play-page.functions.ts missing admin gate) but has NOT been explicitly confirmed as fixed with a code citation — verify this before trusting it's closed.**
- Side-effect discovered + fixed: signed-in users' home feed was ALSO missing clubs/sessions/tournaments/sponsors/whatsapp_groups (pre-existing missing SELECT grants for `authenticated`/`anon` on those 5 tables, not caused by the guest-exemption change) — fixed via migration granting SELECT to both roles + ALL to service_role. Net positive for AdSense too: guests visiting "/" now see real populated data, not empty carousels.
- Progress on H10 CHANGE 7 (Staff Lens realtime): found and fixed a channel-name-reuse bug in `useStaffLens` (multiple hook instances were colliding on one Realtime channel name) — each mount now gets a unique channel. Suggests the realtime subscription for the kill-switch was actually being added; verify it's now genuinely instant, not just deduped.

## ✅ Further shipped 2026-07-02/03 (play page + Adsterra overhaul)
- **Root cause of /play "redirecting to login"**: not /play itself (its own data fns are genuinely public) — several always-mounted root-layout hooks (notifications/membership/XP/presence) require a session and 401 for guests, which fires a global `ilwir:auth-lapse` event; that handler's `isPublic` allowlist never included `/play` or `/`. Fixed by adding both, then Lovable proactively centralized this into `src/lib/public-routes.ts` (`isPublicRoute()` helper) — better than what was asked.
- **AdSense resubmit**: user confirmed clicked. Now waiting on Google's decision (external, nothing more to build).
- **Adsterra was fundamentally broken, now fixed**: old `AdsterraSlot` guessed a script URL from one stored numeric ID using a hardcoded (wrong) domain template (`profitableratecpm.com`, reusing one ID twice) — real Adsterra snippets use a *different* domain (`effectivecpmnetwork.com`) with two distinct values (numeric subdomain ID + separate alphanumeric container hash) and never created the actual container div. Root cause matched user's own independent diagnosis exactly. Rebuilt as `AdsterraNativeBanner` with a real snippet parser (`parseAdsterraSnippet`), correct container-before-script DOM order, dedup guard, cleanup on unmount, shared debug surface with AdSlot's existing `?adDebug=1` system, "Sponsored" label, and admin preview that NEVER injects the real vendor script (shows a static placeholder + saved values as text only — ad networks often refuse to render correctly in dashboard/iframe contexts).
- **Corrected an overclaim**: removed "no approval wait" from Adsterra admin guidance — Adsterra's own docs say new placements can take ~10+ min to approve.
- **/play page order, final**: sponsor showcase ("Powered by," now using the same premium `PartnerWall` marquee/solo-hero/gold-frame component already used on Home/Profile/Store — exported from `SponsorDock.tsx` and reused, not duplicated) → Google AdSense slot → Adsterra slot, each its own stacked block (Adsterra no longer interleaved inside the sponsor carousel).
- **Editable linktree**: `/play`'s action-grid links now live in `play_page_config.play_links` (admin-editable: add/edit/reorder/enable/disable), not a hardcoded array.
- **Install button**: no fake progress bar (there's no real Capacitor binary to download yet — PWA install is instant). Real premium confirmation animation fires only on the actual completed install event.
- **Real HARD BAN violation caught and corrected**: a later Lovable turn added two test files (`adsterra-snippet-parser.test.ts`, `adsterra-retry-reinjects.test.tsx`) despite the standing zero-tolerance ban stated in every prompt — flagged immediately, user confirmed both deleted with no remaining references.

## Still queued, not yet sent as prompts (lower priority, no urgency)
- Design layer for /play: QR-fairness trust strip, live urgency copy, host-facing "Arena Mode" pitch line (proposed as a designer opinion, deferred to a follow-up round by user's own choice at the time).
- H10 CHANGE 8-14 (nav additions for sandbox-checklist/webhook-logs/invite-analytics, dm-security guard fix, webhook-logs realtime-badge relabel, admin-home 3-way dedup, personal-motivation-errors DB persistence, monitoring redirect-stub removal) — see [[ilwir-admin-audit-2026-07-02]].

## Resubmit sequencing — told the user NOT to click Resubmit yet
Correct order: (1) ship the fix above, (2) publish/deploy, (3) use the already-built `/settings/adsense-review` route scanner + rendered-HTML meta check to confirm `/` (and a couple of inner pages) serve real content and the correct meta tag to an unauthenticated fetch, (4) THEN check the policy checkbox and click Resubmit in the AdSense console, (5) expect 24-48h for recrawl and up to 2-4 weeks for a decision (per that page's own copy, which matches Google's stated windows).

**How to apply:** this is a point-in-time finding against `very last after bland`. Before assuming the fix shipped, check whether the Lovable reply actually confirms `_tabs.tsx`'s guard was changed and the ad slot mounted — don't trust a "done" claim without proof, per [[feedback-lovable-execution-contract]].
