# Spec 010 — Google AdSense Monetisation

**Created:** 2026-09-03 · **Trigger:** owner — *"Google Ads must be working... it's already
connected to my Google AdSense and it's not showing. Is it a problem from Google or from
where?"*
**Status:** specification only. Nothing here is claimed complete.

---

## 1. The diagnosis: it is **not** a code problem

Every app-side requirement was probed live on 2026-09-03. All pass:

| Check | Result | Evidence |
|---|---|---|
| `ads.txt` present and correct | **PASS** | `https://ilwirsports.app/ads.txt` → 200 `text/plain`, contents `google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0`. Nonsense-path control → 404 |
| Loader script in live HTML | **PASS** | `pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373` present on `/` and `/play` |
| `google-adsense-account` meta | **PASS** | Present, `src/routes/__root.tsx:290` |
| Slot ID valid | **PASS** | `1739862152` — 10 digits, passes `/^\d{9,11}$/`, not the `REPLACE_` sentinel |
| Gating logic correct | **PASS** | `PlaySponsorSection.tsx:135-143` requires enabled **and** a real slot; `AdSlot.tsx:200` renders **nothing** pre-approval rather than an empty container — which is correct policy behaviour |
| Required pages | **PASS** | `/about`, `/privacy`, `/contact`, `/terms` all 200 |

**So the answer to the owner's question is: neither a bug nor "Google's fault" in the sense of
a fault. It is the site's content profile.** The unit renders blank because Google is not
filling it, and the published reasons for that are content-side.

### 1.1 The real cause — measured

| Sitemap | URLs | Words rendered to a crawler |
|---|---:|---|
| `sitemap-sports.xml` | 113 | **1,355** on `/sports/football` — genuinely good |
| `sitemap-clubs.xml` | 105 | **56** on a sampled club hub — thin |
| `sitemap-venues.xml` | 80 | not sampled, expected thin |
| `sitemap-blog.xml` | 17 | `/blog` index renders **52 words** server-side |
| `sitemap-articles.xml` | **0** | a valid but **empty** urlset — the `articles` table itself holds **2 rows, both `draft`** (measured 2026-09-03), so the generator has produced work that never published |
| `sitemap-pages.xml` | 28 | |

**343 indexable URLs. Roughly 113 carry real content. Roughly 185 are thin.**

Published guidance is consistent on what this produces: the most common rejection is **"Low
Value Content"**, and thin pages are also a common trigger for **ad serving limits on newer
accounts** — which is exactly the "connected but not showing" symptom. One source reports 65%
of rejections resolved by *removing* thin content and adding a handful of genuinely original
pages. Recommended baselines cluster at **15-30 original, substantial articles**, an About
page, a Privacy Policy, clear navigation, and one coherent niche.

ILWIR has the niche, the pages and the policies. What it does not have is **enough substance
per URL**, and its `articles` table holds **two drafts and nothing published** — a gap `OWNER_REQUEST_LEDGER` row H1
has recorded as `TODO` since 2026-08-28.

### 1.2 The second gap: personalized ads need a certified CMP

The owner asked for ads *"according to user interest, not random."* That is the difference
between **personalized** and **non-personalized** ads. Since 16 January 2024, serving
personalized ads to users in the **EEA, UK and Switzerland** requires a **Google-certified CMP
integrated with the IAB TCF**. Non-certified CMPs send incomplete consent signals, and Google
then limits personalized delivery — a direct, published revenue loss.

ILWIR's primary market is Malaysia, which is outside the EEA. But the app serves seven locales
and is publicly indexed, so EEA traffic will arrive. **No certified CMP is in place today.**
Without one, EEA impressions are capped at non-personalized — the "random ads" the owner is
describing.

---

## 2. User scenarios

**US1 — The owner can see why ads are or are not serving (P1).**
The admin Sponsors tab distinguishes "not approved yet", "approved but no fill", "blocked by
consent", and "misconfigured" — four different states that today all look like one blank box.
*Acceptance:* the tab names the actual state and what to do about it.

**US2 — The site meets the published approval bar (P1).**
*Acceptance:* the thin/substantial ratio is inverted — substantial pages outnumber thin ones,
and at least 20 original articles exist.

**US3 — A reader sees ads relevant to them (P2).**
*Acceptance:* personalized ads serve where consent allows, with a certified CMP governing
EEA/UK traffic and a lawful basis recorded elsewhere.

**US4 — Ads never cheapen the product (P1).**
*Acceptance:* no ad appears on a worship surface; no ad shifts layout; the reserved space
never renders as an empty grey box.

**US5 — Revenue is observable (P2).**
*Acceptance:* the owner can see impressions, fill rate and revenue without leaving admin.

---

## 3. Functional requirements

### Diagnosis and observability

- **FR-001** The admin Sponsors tab reports the true serving state — `not-approved`, `approved-no-fill`, `consent-blocked`, `misconfigured`, `serving` — and never presents a blank preview as if it were a configuration error.
- **FR-002** The AdSense preview states plainly that a blank unit before approval is expected, and links to the account's current review status.
- **FR-003** A repeatable probe verifies, on demand: `ads.txt` reachable and matching the publisher ID, loader script present in the served HTML, meta tag present, slot ID valid. Each check reports pass/fail with the observed value.
- **FR-004** Impressions, fill rate and estimated revenue are visible in admin.

### Content — the actual blocker

- **FR-005** Publish at least **20 original, substantial articles** that demonstrate first-hand expertise, are specific to Malaysian grassroots sport, and are not restatements of widely available material. The `articles` table currently holds **two rows, both `draft`** — the generator works; publishing is what does not.
- **FR-006** Every indexable URL either carries substantial original content or is **removed from the sitemap and marked `noindex`**. A thin page that stays indexed counts against the whole domain.
- **FR-007** The 105 club hub pages and 80 venue pages are brought above the substance threshold with factual, generated-from-real-data summaries, or de-indexed. **Nothing is fabricated** — a club with no real data gets de-indexed, never invented prose.
- **FR-008** The `/blog` index renders its post list server-side. It currently renders 52 words to a crawler.
- **FR-009** A measurable definition of "substantial" is recorded and enforced by a gate, so this cannot drift.

### Consent and personalisation

- **FR-010** A **Google-certified, IAB TCF-integrated CMP** governs EEA, UK and Swiss traffic. Non-certified consent handling is not acceptable — it caps personalized delivery.
- **FR-011** Where consent is absent or refused, ads serve **non-personalized** rather than not at all, and the app never treats refusal as an error.
- **FR-012** Consent state is observable in admin, so "no fill" can be distinguished from "consent blocked".

### Product integrity

- **FR-013** No ad renders on any worship surface — Deen, prayer times, qibla, or any Quranic content. This is absolute and outranks revenue.
- **FR-014** Ad space is reserved before load so no layout shift occurs. If nothing fills, the space collapses cleanly rather than leaving an empty box.
- **FR-015** Pre-approval, no placeholder occupies ad layout space — the current `AdSlot.tsx:200` behaviour is correct and must not be "fixed".
- **FR-016** Ad density stays within Google's published policy; ads never obstruct content, and never sit adjacent to a control in a way that invites accidental clicks.

---

## 4. Success criteria

- **SC-001** The admin tab names the true serving state; zero blank previews presented without explanation.
- **SC-002** At least 20 original substantial articles are live and indexed.
- **SC-003** Substantial indexable URLs outnumber thin ones; every remaining thin URL is `noindex` and absent from the sitemap.
- **SC-004** `/blog` renders its full post list to a crawler with JavaScript disabled.
- **SC-005** AdSense reports the site as approved and serving, observed in the account.
- **SC-006** Personalized ads serve where consent allows, governed by a certified CMP.
- **SC-007** Zero ads appear on any worship surface — asserted by a test that fails if one does.
- **SC-008** Zero cumulative layout shift attributable to an ad slot.

---

## 5. Out of scope

Adsterra (a separate network, configured alongside). Any change to the tier or XP systems.
Paid acquisition — this spec is publisher monetisation only. Applying for or modifying the
AdSense account itself, which only the owner can do.

## 6. Constraints

Worship is never monetised and never paywalled. Nothing fabricated — a page without real data
is de-indexed, not filled with invented text. No secret values in Git, logs or screenshots.
The publisher ID `ca-pub-8601180242474373` is public by design and is not a secret; the
AdSense account login is the owner's and is never handled here.

---

## 7. Clarifications

**Q1 — Thin pages: improve or de-index?** (resolved 2026-09-03)
**Both, in this order: de-index first, improve second.** Rationale: the published failure mode
is that thin pages drag the *whole domain*, so removing them from the index is the fast lever
and is reversible. Improving 185 pages is slow; de-indexing them is immediate and can be
undone page by page as real content lands. This also protects FR-007's no-fabrication rule —
a page with nothing true to say is de-indexed rather than padded.

**Q2 — Is the blank unit a bug?** (resolved 2026-09-03)
**No.** All six app-side checks pass (§1). The unit is blank because Google is not filling it.
This spec therefore treats content and consent as the work, not the ad code.

**Q3 — Certified CMP: build or adopt?** (resolved 2026-09-03)
**Adopt a Google-certified CMP.** Building one is not viable: certification is the entire
point, and a home-made banner sends signals Google will not accept, which is precisely the
documented revenue-loss case. Selection is a task, not a decision to defer.
