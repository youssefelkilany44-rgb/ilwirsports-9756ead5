# Spec 036 — owner screenshot comments A88–A91 (12 November 2026 MYT)

Extend A01–A87 without renumbering. Four supplied browser annotations are evidence of visible behavior, not authority to fabricate attendance, reviews, venue outcomes or XP. Prior A70/A75/A79/A82/A84 already cover overlapping review and Arena requests.

| ID | Owner comment | Phase A baseline | Phase B/C/D acceptance |
| --- | --- | --- | --- |
| A88 | History host “Copy review link” blocked; title-based premium link and ready invitation; joined player direct review | `_tabs.sessions.tsx` had host copy via UUID, `Use again` absolutely positioned at bottom-right z40; canonical `/session/{slug}/review` exists, and MCP returns it | Implemented isolated source: slug-first path, full host chat invitation, resilient clipboard fallback, joined-member direct CTA, reuse in document flow; no attendance XP auto-award. Focused test and authenticated 375/472px tap QA required; exact live build SHA required |
| A89 | Session validation by real scan **or review from actual joined player** | `getSessionDetail` currently uses non-host `attended` status only. Production as checked: 1 session with non-host attended status, 0 accepted attendance_proofs, 1 pending member review, 0 visible joined-member reviews | **OPEN product-policy and safe implementation:** treat a moderated genuine joined-player review as **community-reviewed**, not proof of physical presence. Keep QR/independent corroboration for `attended`, +40 XP and attendance leaderboard. Different explicit badges; no self-review spam, pending/guest/waitlist counts |
| A90 | Home 48 “hosted worldwide” should represent validated sessions, parity with /play | `countHostedSessions` counts public, noncancelled, non-QA hosted sessions; 48 cannot be relabelled verified. /play uses public open snapshot (different metric) | **OPEN:** display clearly distinct `hosted`, `community-reviewed`, `attendance verified` counts with identical predicates where duplicated, one shared server helper and relevant hydrated /play/Home tests; never turn 48 into a false verified count |
| A91 | Homepage 1 MVP people honoured and leaderboard parity | Production distinct session MVP award players = 1, award rows = 1, resolved sessions = 1; source `countMvpPlayers` unions session and tournament distinct winner IDs (votes excluded) | **SOURCE+DB VERIFIED**; 1 matches screenshot. Verify same correct scope on /play and leaderboard, award resolution, no double counting or fake XP; production mobile acceptance OPEN |

## A82 Arena offline audio follow-up (existing annotation, not A92)
Source `arena-engine.tsx` already has midrange Biquad EQ, DynamicsCompressor, capped gain, and a three-blast 1.2s signal with 0.35s gaps. MDN Web Audio requires gesture for autoplay unlock. Browser cannot override OS/device speaker max, hardware clipping or acoustical noise; do not chase dangerous clipping. Pending: physical Android/iOS/tablet audible intelligibility, offline sound after warm cache, visual flash/haptic secondary cues, a clear on-device Test sound and user mute preference.

## SEO/AdSense non-duplicate checkpoint
Article editorial MCP now healthy; 63 total articles (57 published, 6 drafts), one internally qualified source-backed article against the **internal** 15 target (not a Google minimum). ads.txt/robots/seven trust pages pass, AdSense loader currently disabled pending approval. Source-backed, original and useful articles plus Search Console index reports required; no guarantee of Google indexing or AdSense approval. Do not alter manual author copy or bulk publish thin pages.

## Release gates
- A88 isolated branch must pass targeted History/reuse/session-core tests, 8GB TypeScript, static diff/security review, protected main fast-forward hook, Lovable sync+publish and live authenticated 375/472/1280px tap/copy/route QA.
- A89–A90 safety/predicate design remains open; do not mutate production attendance, scans, reviews, XP or database grants just to satisfy a screenshot count.
- A91 source+DB only, cross-surface QA open; A82 physical sound limits remain.
