# Spec 009 — The Admin Operating Surface

**Created:** 2026-09-03 · **Trigger:** owner — *"The admin has tabs also, the other tabs, not
only analytics. There is SEO and articles and system and all the categories of the tabs there
should be working."*
**Status:** specification only. Nothing here is claimed complete.

---

## 1. Why this spec exists

`OWNER_REQUEST_LEDGER.md` row **G1** has said since 2026-08-28: *"Every admin tab audited for
real input/output logic — owner: 'feels like dead tabs'."* It is still `TODO`. Spec 006
covers only the Store admin tabs (S-A03…S-A10) and spec 007 covers the admin *registry* and
guides. **No spec owns the other ninety-one tabs.** This one does.

### 1.1 The measured inventory

`ls src/routes/ | grep ^admin` returns **116 route files** on `04a54fef7`. Grouped by domain:

| Domain | Count | Routes |
|---|---:|---|
| **Store** | 25 | `admin.store.*` — owned by spec 006, **out of scope here** |
| **System, diagnostics & health** | 22 | `diagnostics`, `debug`, `errors`, `perf`, `audit`, `audit-log`, `webhook-logs`, `installs`, `pwa`, `push-diagnostics`, `prayer-tz-debug`, `onboarding-diagnostics`, `auth-email-diagnostics`, `auth-emails`, `email-health`, `email-domains`, `security-findings`, `sandbox-checklist`, `entity-backfill`, `import-audit`, `import-verify`, `operations-coverage` |
| **Notifications** | 8 | `notifications` + `.audit`, `.campaigns`, `.campaigns.$id`, `.campaigns.status`, `.deep-link-tester`, `.monitoring`, `.sw-failures` |
| **SEO & content** | 11 | `articles`, `articles.$id`, `article-clusters`, `seo-audit`, `seo-dispatch`, `seo-findings`, `seo-hub-qa`, `seo-insights`, `seo-scan`, `announcements`, `branding` |
| **People & access** | 9 | `users`, `roles`, `permissions-test`, `authorization-outcomes`, `dm-security`, `invite-tokens`, `invite-analytics`, `invite.$token`, `memberships` |
| **Money** | 7 | `payments`, `payments-health`, `payouts`, `orders`, `orders.$id`, `orders_.$id.slip`, `shipping` |
| **Competition** | 8 | `competitions`, `competitions-queue`, `leagues`, `leagues.$leagueId`, `leagues.index`, `mvp`, `flex-disputes.$matchId`, `organizers` |
| **Venues & places** | 5 | `venues`, `venue-signals`, `venue-coverage`, `venue-coverage-reports`, `mosque-metrics` |
| **Analytics** | 7 | `analytics`, `funnel`, `invite-analytics`, `permission-denied-analytics`, `reports`, `xp-audit`, `ai-calls` |
| **Auth & shell** | 6 | `admin`, `admin.index`, `login`, `forgot-password`, `reset-password`, `features` |
| Other | 8 | `qr`, `sponsors`, `splash`, `support`, `personal-motivation-errors`, `play-page-audit`, `reputation-verify`, `wishlist-alerts-preview` |

**91 tabs in scope** (116 minus the 25 Store routes owned by spec 006).

### 1.2 What is already known, and must not be re-litigated

- **RBAC is fully built** (6-role enum). Do not rebuild it.
- **`admin.security-findings.tsx` is intentionally localStorage/demo.** It is not a defect.
  It must, however, *say so on screen* — an operator cannot tell a demo from a live console.
- Four of the largest files are `admin.store.products.tsx` (4,184 lines),
  `admin.sponsors.tsx` (2,121), `admin.ai-calls.tsx` (1,797), `admin.analytics.tsx` (1,621).
  Size is a maintainability signal, not by itself a defect.

---

## 2. The core question

An admin tab can fail in four distinct ways, and "feels like a dead tab" does not distinguish
them. This spec exists to distinguish them, because the remedy differs completely:

| Class | What the operator sees | Real example already found in ILWIR |
|---|---|---|
| **A — Genuinely empty** | Correct empty state, no data yet | `articles` has 0 rows; `sitemap-articles.xml` is a valid empty urlset |
| **B — Broken read** | Blank or error where data exists | The admin globe looked dead because `lookupCity` did exact-string matching against 11 entries |
| **C — Control that does not control** | A button that changes nothing | Recorded as a standing defect class in prior audits |
| **D — Demo presented as real** | Plausible data that is fabricated | `admin.security-findings` is localStorage |

**Every tab must be classified into exactly one of A/B/C/D before any fix is written.**
Classifying is the deliverable; fixing follows from it.

---

## 3. User scenarios

**US1 — An operator can tell live from dead (P1).**
Opening any admin tab, an operator knows within one screen whether they are looking at real
data, an honest empty state, or a demo.
*Acceptance:* every tab shows its data source truthfully; no demo surface reads as live.

**US2 — Every control does what its label says (P1).**
*Acceptance:* every button, toggle and form on an admin tab produces an observable effect —
a row written, a state changed, a job dispatched — or it is removed.

**US3 — The admin is usable on a phone (P2).**
*Acceptance:* every in-scope tab is operable at 375px; no horizontal page scroll; tap targets
meet the app minimum.

**US4 — Nothing privileged is reachable without authority (P1).**
*Acceptance:* every admin mutation is authorised server-side and proven from the **denied**
side with a real Postgres `42501` or an equivalent runtime refusal.

**US5 — The operator can find the tab they need (P2).**
*Acceptance:* 91 tabs are grouped and named so an operator reaches the right one without
opening several.

---

## 4. Functional requirements

### Classification and truthfulness

- **FR-001** Every one of the 91 in-scope tabs is classified A, B, C or D per §2, recorded in a single inventory file with its route path, its domain, and the evidence for its class.
- **FR-002** Every tab states its data source on screen. A demo or placeholder surface says so plainly; `admin.security-findings` is the known case and must be labelled, not removed.
- **FR-003** No admin surface displays fabricated data. An empty table renders an honest empty state naming what would appear there and why it is empty.
- **FR-004** No count, badge or metric is rendered from a value the query did not actually project. Every `.select()` must project every field the component reads.

### Controls

- **FR-005** Every interactive control on an in-scope tab produces an observable effect, or is removed. A control whose effect cannot be observed is class C and is a defect.
- **FR-006** Every destructive admin action (delete, refund, revoke, force-close) requires confirmation and writes an audit row identifying the actor.
- **FR-007** Every admin mutation is authorised **server-side**. Client-side gating is presentation only and never the boundary.

### Access and safety

- **FR-008** Every in-scope tab is proven inaccessible to a non-admin from the denied side, with a real runtime refusal — never a source-file read and never a mocked client.
- **FR-009** Admin surfaces never print row-level personal data — no emails, names, IDs, coordinates or tokens — into logs, exports, screenshots or evidence records.

### Presentation

- **FR-010** Every in-scope tab is operable at 375px with no horizontal page scroll; wide tables scroll inside their own container.
- **FR-011** Every in-scope tab meets the app's contrast and minimum-size standards, measured against the actual background behind the text.
- **FR-012** The 91 tabs are grouped into the nine domains in §1.1 in the admin navigation, each domain named in plain language.
- **FR-013** Every tab has a one-line purpose statement, so an operator knows what it is for without opening it.

### Content and SEO domain

- **FR-014** The eleven SEO and content tabs each state what they scan, when they last ran, and what to do with the result. `articles` having zero rows is class A and must present as such, not as failure.
- **FR-015** Any tab that dispatches a job (`seo-dispatch`, `seo-scan`, `entity-backfill`, `import-verify`) reports the job's real outcome — queued, running, succeeded, failed — never an optimistic success.

---

## 5. Success criteria

- **SC-001** All 91 in-scope tabs are classified A/B/C/D with evidence; zero unclassified.
- **SC-002** Zero class-D surfaces remain unlabelled.
- **SC-003** Zero class-C controls remain: every control acts or is gone.
- **SC-004** Every in-scope tab has a recorded denied-side refusal for a non-admin.
- **SC-005** Zero in-scope tabs scroll horizontally at 375px.
- **SC-006** An operator, given a task in plain language, reaches the correct tab first time.
- **SC-007** Zero admin defects are first reported by the owner rather than by this audit.

---

## 6. Out of scope

The 25 `admin.store.*` routes (spec 006). The admin registry and guide system (spec 007).
Rebuilding RBAC — it is complete. Removing `admin.security-findings` — it is intentional and
needs a label, not deletion. Any change to the XP engine.

## 7. Constraints

Constitution unchanged: never disable RLS or use broad `USING(true)`; every admin mutation
needs server-side auth; `display_tier` is visual only; nothing fabricated; no secret values in
Git, SQL, logs, prompts or screenshots; HitPay stays sandbox.

## 8. Clarifications

**Q1 — Depth versus breadth.** With 91 tabs and finite agent time, does the owner want every
tab classified shallowly first (breadth, one pass, then fix by severity), or the nine domains
audited deeply one at a time (depth, fewer tabs but fully finished)?
**Resolved 2026-09-03 — breadth first.** Classification is the deliverable of Phase 1 for all
91; fixes are ordered by class and severity afterwards. Rationale: the owner cannot currently
tell which tabs are dead, and a full classification answers that in one pass, whereas a deep
audit of one domain leaves 80 tabs still unknown.
