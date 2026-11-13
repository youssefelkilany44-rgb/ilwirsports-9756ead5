# Spec036 — R71 owner browser annotations (2026-11-14 MYT)

Six direct owner screenshots, deduplicated under existing Ask/club discovery, UX, and A102 payments/roster groups. Do not confuse a screenshot with proof of backend permissions. Source checks and review gates are separate from release claims.

| # | Scope | Owner instruction | Safe acceptance |
|---|---|---|---|
| 1 | /deen Ask ILWIR guided walks | Add change-profile-photo guidance with clear path, direct link, camera/gallery, crop and upload | Fourth guided entry leads to actual /settings/account/edit; no fabricated upload endpoint; mobile composer stays reachable; locales supported |
| 2 | session lineup WhatsApp share | Split Halves ON: explain exact 1H/2H/full choice, which segments and position, live roster per segment; OFF: legacy copy unchanged | In draft A102 PR #43; no deployment until segment allocation, privacy, payment/QR, and real-auth JOIN QA |
| 3 | /clubs world-wide public hubs | Keep clubs as ownerless community meeting points; useful location-specific editorial, chat, trust, join CTA, SEO/AEO/GEO; 112 candidates | Existing club directory allows joins but has schema owner_id; do not delete/change ownership and do not publish 112 interchangeable articles. Only source-backed unique hubs indexable; Google may not index even compliant pages. Locale policy, moderation and abuse reviewed before scaled rollout |
| 4 | /clubs malformed KL... listing | Delete the erroneous gibberish hub | Via audit-confirmed staff moderation, suspended id cc3a2ec0-e75a-4158-ab0e-d7baf66f1a31. Removed from normal discovery without destroying member records; permanent deletion deferred until FK/privacy review |
| 5 | /clubs KL swimming community listing | Move the existing swimming club back into public hubs | Audited staff action changed club 409e4482-296d-43a9-aaf1-2bb18fe41325 from community to directory; one other same-name directory record remains; canonical dedup/roster preservation separate |
| 6 | /clubs/222ba8e7-4e26-4308-82dc-020cfd3032e8 | Improve mobile tab collisions, section arrangement and discoverability | 44px minimum tab targets, horizontal scroll hint, arrow navigation keeps active tab visible; authenticated live mobile QA needed |

## Phase A (audit)
- Examined exact profile edit form: Camera/Gallery selects an image, AvatarCropModal provides crop, confirmation writes the avatar immediately (not dependent on Save profile), and cached profile gets invalidated.
- Existing Ask ILWIR list owns a min-h-0 overflow-y-auto scroll region and leaves the composer outside it.
- Club tabs use role=tablist and keyboard roving tab index, but the right-edge About control is visually truncated at narrow widths with no scroll cue.
- Inspected draft PR43, its uncommitted security attestation migration, and its explicit JOIN authorization hold. Real-money release is not accepted.
- Google Search policies prohibit scaled near-duplicate/low-value generation for search manipulation. Do not assert guaranteed Google indexing or AdSense approval.

## Phase B (safe UI tranche)
- Direct photo guide alongside existing three with English, Malay, Arabic metadata and an authenticated route link.
- Club tab targets and swipe cue improve 375/491px navigation without changing memberships, attendance, or payment states.
- Keep public AdSense verification-only setup; no live ad placement until Google approves site.

## Phases C/D
- Focused Ask/club regressions 21/21 PASS in 3 suites; diff-review 0 findings. (Deep walkthrough tests emitted nonfatal ECONNREFUSED localhost:3000 telemetry warnings; assertions passed.) TypeScript + protected guard + code-review; PR merge to GitHub main and exact Lovable imported SHA; production route screenshots and mobile manual QA required.
- Screenshot #2 A102 and article automation quality expansion stay OPEN until attested two-account transaction QA, genuine community content, privacy moderation, and AdSense decision.
