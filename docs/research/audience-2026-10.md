# ILWIR SPORTS audience research — October 2026

Spec 022 T175 / FR-082. Sources accessed 2026-10-22. Desk research; no interviews, survey,
conversion experiment or live customer-session analysis was conducted. Product recommendations below
are hypotheses to test, not measured ILWIR customer preferences. No market-size or conversion estimate
is asserted. Existing task IDs remain the implementation plan.

## Evidence and limits

The brain search returned raw marketing notes about WhatsApp community seeding, not approved audience
research. They are not treated as customer testimony. The sources below are original research or the
platforms' own documentation. Public competitor pages establish a documented interaction, not the
quality or adoption of an authenticated app journey. Wigolo cache was checked first; its search
transport then closed, so current pages were checked with the available web tool.

| Source | What it supports | Boundary |
|---|---|---|
| [IIUM qualitative review, DOI 10.31436/id.v32i1.1940](https://journals.iium.edu.my/intdiscourse/index.php/id/article/view/1940) | Sports attire and religious accommodation can present difficulties for Malaysian Muslim women athletes | Observation/document analysis; not an ILWIR user survey or population prevalence estimate |
| [Adachi, Playing with Islam, 2026](https://www.jstage.jst.go.jp/article/sptgender/24/0/24_7/_article/-char/en) | Interview research examines how Malaysian university athletes negotiate faith and participation | University athletes are not interchangeable with all recreational players |
| [DEUCE official league rules](https://deuceleague.com/league-rules) | Documented scheduling, result confirmation, ranking and cancellation responsibilities | Do not copy its scoring into ILWIR; ILWIR's owner-approved rules remain authoritative |
| [Kotam registration/rules](https://kotamleague.com/PlayerRegistrationtnc.asp) | Local self-scheduled league structure, divisions and repeat-opponent rules | Benchmark clarity, not permission to change ILWIR scoring |
| [Playtomic player cancellation help](https://playerhelp.playtomic.com/hc/en-gb/articles/19831672824465-Cancellation-Policy-for-Open-Matches-Padel-Tennis) | Explicit cancellation windows and instructions for player action | Applies to that product/match type, not ILWIR's refund terms |
| [Playtomic manager cancellation help](https://helpmanager.playtomic.com/hc/en-gb/articles/20535128515601-How-to-cancel-an-Open-Match) | Explicit cancellation outcomes and refund destination | Documentation, not an observed transaction or Malaysian rail guarantee |
| [WhatsApp Privacy at a Glance](https://faq.whatsapp.com/236979282604093) | Ordinary group members can see one another's phone numbers; community visibility differs | Do not generalize an ordinary-group rule to every WhatsApp surface |
| [Google contributed-content guidance](https://support.google.com/contributionpolicy/answer/7400114?hl=en-GB) | Genuine experiences and independent reviews matter; incentives on external Google reviews are restricted | This is an external-platform rule, not evidence that ILWIR's internal rating-neutral XP is prohibited |

## Motivations and trust

For a player, finding a compatible game, understanding its skill expectations and knowing the next step
are plausible sources of value. DEUCE explains the season and its result/ranking rules; Kotam documents
self-arranged play and opponent limits. These are observable patterns, not proof of why ILWIR players
join. The useful benchmark is whether a newcomer can answer: who can join, what happens after joining,
who arranges the venue, how attendance is verified, and who resolves a disputed result.

For a host, roster uncertainty, changing attendance and repeated messages are reasonable investigation
topics. They are **hypotheses**, not findings from an ILWIR host interview. Show actual joined/waitlisted
records and the real payment/approval state instead of manufacturing social proof. Ask a first-time host
to narrate the create → invite → approve → check-in → recap flow during Phase D; record where the interface
fails to answer their next question. Never manufacture testimonials or attendance counts to fill gaps.

## Money anxiety

Playtomic separates player cancellation instructions from manager cancellation operations and describes
refund outcomes. That separation is the transferable design pattern: show the payer what will happen,
and give staff the authority and audit they need. Its exact windows and fee treatment must not silently
become ILWIR policy. ILWIR already has the owner's refund ceiling and paid/fulfilled/partially-refunded
preconditions in FR-012.

Test whether a player can distinguish pending receipt review, approved payment, rejected receipt,
refund requested and refund confirmed. A success toast or redirect is not payment truth. The paid-join
runner must verify the stored outcome and its notifications. For store shoppers, repeat a price edit
followed by a new cart quote; the amount displayed must follow the authoritative quote, with the
original paid order retaining its own immutable snapshot. Do not claim savings from an invented price.

## Sisters' privacy and faith fit

The IIUM review and the Malaysian university interview study support treating religious accommodation
and women's agency as product concerns. They do not establish that every Muslim woman wants the same
format. Ask about the actual session requirements instead of assigning preferences by gender.
“Women only”, photography permission, a private location and female instruction are distinct claims;
each needs actual host/venue truth before it appears in a listing. Never imply that a prayer space or
mosque facility has been verified without evidence.

WhatsApp's ordinary-group phone visibility makes contact disclosure a concrete privacy comparison.
Keep ILWIR private sessions behind their real access boundary, avoid roster/contact data in public
JSON-LD or share previews, and make review/photo publication consent separate from participation.
Choosing not to post a public photo must not prevent a player from receiving the core service.
Worship remains free and private, as required by the existing project rules.

## WhatsApp-group organising

WhatsApp remains a plausible acquisition and invitation surface; this desk research did not measure how
many Malaysian groups use it or how much time organisers lose. Two coordination hypotheses deserve a
Phase D walkthrough: an important venue/time change gets buried, and a payment screenshot becomes hard
to match to the current roster. Do not present those as observed ILWIR incidents without a source.

The product response is a shareable link to one current source of truth: real session details, access
state, payment instructions and RSVP/waitlist status. A share action should be initiated by the user;
it is not authorization for an agent to message a group. A cancelled or private session must not retain
a misleading public join preview. The host's review request should share the actual ended session's
review link, rather than a generic homepage that loses context.

## Review psychology and moderation

The central trust distinction is experience, not praise. The specification's verified marker must be
backed by real attendance; an unverified guest contribution must not acquire the marker merely by
signing in. A rating-neutral internal XP award should be disclosed and must not depend on five stars,
public photo consent, or deleting criticism. This is a product-integrity recommendation; no experiment
here measured the effect of XP on review quality.

Google's external review rules require a separate boundary: do not repurpose ILWIR's internal XP mechanic
to solicit incentivized Google/Maps/Play ratings. Staff must moderate using recorded reasons, preserve
the specified recovery window, and keep aggregate ratings synchronized with visible/hidden/deleted
state. Negative feedback should have the same submission path as positive feedback. Reviews, recaps
and photos should come from real sessions; purchased traffic and fabricated reviews are excluded.

## Benchmark deltas to test

| Benchmark | Pattern to borrow | ILWIR verification |
|---|---|---|
| Kotam | Rules and the opponent/season model are explicit | A newcomer can find conduct, eligibility and result instructions without a staff explanation |
| DEUCE | Scheduled steps, result/ranking treatment and dispute responsibilities are described | Walk the actual proposal/acceptance/venue/QR/report/confirm/dispute paths; retain ILWIR Honours rules |
| Playtomic | Cancellation actions and outcomes are explained for the relevant actor | Player and staff see a consistent payment/refund state and know which action remains available |
| WhatsApp | Sharing reaches an existing social group with little ceremony | Deep link retains session/review context without publishing private roster/contact data |

## Ten concrete recommendations, mapped to existing tasks

| # | Recommendation | Existing task | Acceptance observation |
|---|---|---|---|
| 1 | Keep conduct and scoring/result Quick Guides reachable where players join and report | T031, T032, T039 | Player can explain eligibility and next step from the screen; no competitor name in customer copy |
| 2 | Preserve private-session sharing boundaries | T022, T026 | Private share link requests sign-in/access and never leaks roster/contact data |
| 3 | Explain the actual paid-seat/refund state through the complete journey | T024, T016 | QR receipt → approval → refund produces one authoritative outcome and no excess refund |
| 4 | Ensure the next product read and quote use the edited price | T160, T161 | Real handler/feed/query tests plus Phase D browser/cart verification |
| 5 | Make the actor responsible for a disputed result clear | T034, T035, T036 | A player reaches the organizer's audited resolution path without inventing results |
| 6 | Tie verified reviews to attendance, keep guest status distinct, keep XP rating-neutral | T140, T141, T180, T181 | Positive and negative ratings follow the same checks and reward rule |
| 7 | Separate public-photo consent from review/session participation | T182 | Review submission works without a photo; published photos have the required moderation/consent state |
| 8 | Share the ended session's precise review link and cap reminders | T143, T183 | User-initiated share retains context; repeated reminder requests respect the configured cap |
| 9 | Keep review moderation reversible and aggregates consistent | T185 | Staff hide/restore; admin delete; public counts/JSON-LD match the visible review set |
| 10 | Make public city claims and price bands derive from actual eligible data | T101, T103, T109 | Empty city has no invented activity/price; rendered range separates currencies; policy links resolve |

All ten map to existing tasks. No new Phase R implementation task is proposed from this desk-research
pass. The hypotheses require Phase D observation, not another unapproved feature. TIER PERK IDEA:
Free/Plus keep full safety/privacy and review submission; Pro/Elite could receive host review-trend
analytics from real aggregates. Proposal only; no tier gate implemented.

The named UX-researcher and Malaysia-marketing expert skills and their complete persona documents were
read and applied as review rubrics in this session: separate hypotheses from observations, avoid
demographic/religious stereotypes, triangulate claims, protect research consent, and map each
recommendation to an observable task. This is skill-based analysis by the coordinator, not an
independent human study or a separately running WorkBuddy expert. The marketing corpus path was checked;
current primary sources were used for the changing platform behavior above.

NOT DONE: first-hand interviews; signed-in competitor walkthroughs; measured ILWIR conversion, retention
or money-anxiety prevalence; independent expert validation. These limits must remain visible when using
the recommendations.
