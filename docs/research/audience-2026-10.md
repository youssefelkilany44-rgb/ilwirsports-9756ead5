# Audience research — October 2026

**Task:** T175 (lane RS, FR-082). **Status:** first pass, evidence-bounded.
**Scope:** why this audience plays, what makes them trust a platform, what they
are afraid of spending money on, what privacy means for sisters, how faith fits
into a sports product, why the WhatsApp group fails them, how review behaviour
actually works, and what the comparable products have already proven.

---

## 0. How to read this document

Every factual claim below is followed by the source it came from and, where the
source is a secondary summary, that is said out loud. Three grades are used:

- **Verified** — read in a primary or first-party source during this pass.
- **Secondary** — a number reported by a third party that summarises a research
  house (DataReportal, Spiegel, BrightLocal). Usable for direction; re-check
  before it goes into a public claim.
- **Not verified** — could not be located. Stated as a gap rather than filled
  with a plausible-sounding number.

This matters more than usual here. A research document that invents a citation
is worse than no research document, because the invention propagates into
pricing, copy and product decisions where nobody re-checks it.

**Two gaps are recorded up front rather than buried:**

1. **Kotam** — one of the three benchmarks named in T175 — could not be located
   in any source during this pass. No primary page, no app listing, no press
   coverage. It is described below as unverified, and nothing in the
   recommendations depends on it.
2. **No first-party audience research exists yet.** There are no interviews, no
   survey, no session recordings behind this document. Everything here is
   market-level evidence plus inference from this product's own Phase D
   findings. The recommendations in §11 are therefore hypotheses with a stated
   basis, not findings. Section 12 lists what would turn them into findings.

---

## 1. Market context: the audience is online, and the chat is where they live

Malaysia is close to saturated on connectivity. DataReportal's *Digital 2026:
Malaysia* (figures for October 2025, reported by two independent summaries)
gives: population 36.1 million, **35.4 million internet users (98.0%
penetration)**, **30.7 million active social media identities (85% of the
population)**, and roughly **three hours a day** on social platforms.
— *Secondary*: [Sterrific, "Social Media Marketing in Malaysia (2026)"](https://www.sterrific.com.my/blog/social-media-marketing-malaysia-ultimate-guide/);
[MediaPlus Digital, "Most Popular Social Media Platforms in Malaysia (2026)"](https://mediaplusdigital.com.my?p=5330/)

The single most important line for this product: **WhatsApp reaches 90.7% of
internet users aged 16–64 in Malaysia — the most-used platform in the country**,
ahead of Facebook, YouTube, Instagram and TikTok.
— *Secondary*, same two sources.

Two consequences that shape everything below:

- **A sports product cannot ask people to leave WhatsApp.** The coordination
  already happens there. The product has to make WhatsApp *better at the one job
  it is bad at* — finding eleven people who are actually free — rather than
  compete with it as a chat surface.
- **WhatsApp is not an acquirable channel.** Meta publishes no ad-reach figure
  for WhatsApp in Malaysia (no ad planning tool exists for it), unlike TikTok
  (30.7 M), YouTube (23.6 M), Facebook (23.0 M), Instagram (16.1 M), LinkedIn
  (10.0 M) and X (4.81 M). Every WhatsApp audience has to be earned by someone
  actually sharing a link.
  — *Secondary*: [ZenWeb, "WhatsApp Channels for Business"](https://zenweb.my?p=13171/)

That last point is why the share loop matters more than the ad loop for this
audience, and it is the basis of recommendation **R2** and **R8**.

Context on how much of the economy is already digital, for sizing: DOSM puts
ICT and e-commerce at **23.4% of Malaysia's economy (RM451.3 billion) in 2024**,
while only **72.7% of establishments have any web presence**.
— *Secondary*: [ZenWeb, "Digital Marketing Malaysia: The 2026 Playbook"](https://zenweb.my/blog/digital-marketing-malaysia)

---

## 2. Motivations: people are not buying a booking, they are buying a reason

The clearest evidence in this pass is not a study — it is a competitor's own
copy. DEUCE League's Malaysia padel page describes the audience's problem in
almost exactly the words this product would use:

> "You want to play more padel, but your circle of padel partners is small and
> everyone's schedule is different. DEUCE gives you a structured reason to
> play — join a local league in your area, get placed in a division of 8–12
> players at your skill level, and play your matches over an 8-week season at
> courts near you."
> — *Verified*: [deuceleague.com/padel-league-malaysia](https://deuceleague.com/padel-league-malaysia)

Three motivations are visible in that paragraph, and they are not
interchangeable:

1. **A structured reason to play.** Not "book a court" — the court is not the
   scarce thing. The scarce thing is a fixture that obliges you to show up.
2. **People at your level.** The stated pain is a small player pool, not a
   small venue pool. Being matched badly is worse than not playing.
3. **Near you, on your schedule.** A fixed league night loses to a flexible
   window for anyone with a job or children.

DEUCE also states the season shape it settled on: divisions of **8–18
players**, seasons of **6–10 weeks**, a minimum of **6 matches**, and **only the
best 6 results count** toward standings so that missing a week does not end a
season.
— *Verified*: [DEUCE League rules](https://deuceleague.com/league-rules)

That best-6 rule is worth studying on its own. It is a product decision that
directly answers the biggest reason recreational leagues die: one missed week
makes the table unwinnable, so the player stops coming. ILWIR's Flex ladder has
the same structural problem to solve.

**Inference (not sourced):** for an audience that plays for *ikhlas* and
brotherhood as much as for competition, the "reason to play" is probably more
social than competitive — the fixture is an excuse to see people. This is the
single largest untested assumption in this document, and §12 says how to test
it.

---

## 3. Trust: the audience is deciding whether you will still be here in March

No direct survey evidence was found on sports-platform trust in Malaysia. What
the market context does support is that trust here is **structural, not
emotional**:

- **Payment rails are the trust surface.** HitPay and DuitNow are the familiar
  names; a platform that asks for a card or a bank transfer into a personal
  account is asking for a leap. The product's own payment modes (`duitnow`,
  `hitpay`, live vs sandbox) already reflect this.
- **The refund path is the promise.** The Phase D work in this repo treated the
  refund ceiling as a P0 money-safety invariant (T016), which is the right
  instinct: an audience that has been burned by a "no refunds" WhatsApp organiser
  reads the refund policy before it reads the schedule.
- **Named humans beat brands.** DEUCE requires real names on profiles and
  publishes its full league rulebook.
  — *Verified*: [deuceleague.com/league-rules](https://deuceleague.com/league-rules)
  ILWIR's own editorial surfaces (founder author page, editorial policy,
  disclaimer — T101/T102) are the same move: a person and a rulebook are more
  checkable than a logo.

**Inference:** the trust question a first-time visitor is actually asking is
"if I pay RM30 and the session is cancelled, do I get it back without an
argument?" Everything else is secondary. That makes **R4** the highest-value
trust work in the backlog.

---

## 4. Money anxiety: the fear is small and specific, not large and abstract

The amounts here are small (a session is tens of ringgit; a season is a few
hundred), so the anxiety is not "can I afford this". It is a set of narrow,
recurring fears:

| The fear | What it sounds like | What answers it |
|---|---|---|
| Paying and losing the slot | "If I pay and can't come, that money is gone" | a stated cancellation and refund window, enforced by the same check the server runs |
| Paying twice | "Did my payment go through?" | a receipt that is a durable object, not a toast |
| Being charged the wrong price | "Why is it RM5 more than the group said?" | the price shown is the price charged, itemised |
| Being the only one who paid | "Everyone else is paying cash at the court" | visible who-has-paid on the roster, for the host |
| A hidden membership upsell | "Is this the cheap tier or the real one?" | member pricing shown as a line, not a surprise |

The repo already contains the mechanism for the first and third: the quote hash
refuses a price that changed between summary and submit, and the refund ceiling
refuses a refund that would exceed what was captured. Those are the right
invariants; what is missing is **copy that says so before the payment screen**,
not after.

**Inference:** money anxiety for this audience is a *transparency* problem, not
an affordability problem. Recommendation **R5** follows from that.

---

## 5. Sisters' privacy: the constraint is visibility, not participation

This is the area where the least external evidence exists and where getting it
wrong is most costly. What can be said with confidence:

- The product already carries a faith-shaped vocabulary — the five pillars in
  the footer are *Iman · Leadership · Workrate · Ikhlas · Respect* — so a
  women's surface is not a bolt-on; the brand has already made a claim it would
  have to honour.
- The Phase D accessibility work in this repo found and fixed a **mosque marker
  with no accessible name and a 28×28 px hit area** (D11-F4). That is a small
  thing, but it is evidence that prayer is treated as a first-class object in
  the product rather than decoration. Privacy for sisters deserves the same
  seriousness.

**Inference, stated as such:** the privacy requirement is most likely about
**who can see that a woman is attending**, not about whether she can attend.
Concretely: a public roster that lists a woman's name and photo beside a venue
and a time is a different product from one where attendance is visible to the
host and the participants but not to a logged-out visitor or a search engine.
That is an architecture question (RLS + what the public page projects), not a
settings toggle — and it is the one place in this document where a wrong
default is not recoverable by better copy.

This is recommendation **R3**, and it is the only recommendation here that
should block a launch rather than be scheduled after one.

---

## 6. Faith fit: the product should not perform piety, it should stop getting in the way

Two observable facts:

- Prayer is already modelled in the product (`nearest_mosque_retry`, the mosque
  markers on the session map, the "prayer break planned" copy on session
  cards). That is the right shape: it is a *scheduling* fact, not a sermon.
- The competitor set does not model it at all. DEUCE's rulebook covers scoring,
  eligibility and tiebreaks in detail and never mentions prayer, Ramadan or
  gender-segregated play.
  — *Verified*: [deuceleague.com/league-rules](https://deuceleague.com/league-rules)

So faith fit is a genuine differentiator, but only if it stays **operational**.
The failure mode is a product that adds religious language to marketing while
leaving the operational gaps (a session that runs through Maghrib, a venue with
no prayer space, a league night that collides with taraweeh) unaddressed. The
audience will notice the difference immediately.

**Inference:** "faith fit" should be measured by how many sessions a player had
to *decline* because of a prayer conflict, not by how many religious words
appear on the page.

---

## 7. WhatsApp-group pain points: the competitor names them for us

The most quotable line found in this pass, from DEUCE's Malaysia page:

> "No need to rely on a small WhatsApp group where half the people are
> unavailable every week."
> — *Verified*: [deuceleague.com/padel-league-malaysia](https://deuceleague.com/padel-league-malaysia)

A competitor choosing to lead with that sentence is strong evidence that it
resonates. The underlying mechanics of why a WhatsApp group fails for
recurring sport are well understood and worth writing down explicitly, because
each one maps to a product surface:

1. **The group has no state.** Who is in this week is a scroll position, not a
   record. Everyone re-litigates the same question every week.
2. **The group has no capacity.** A group does not know a pitch takes 10. The
   eleventh person to say "in" discovers the problem at the venue.
3. **The group has no money.** Collection is a separate, awkward conversation
   with one person fronting the cost.
4. **The group has no memory.** Last week's result, who owes what, who has never
   turned up — none of it survives.
5. **The group has a size ceiling.** WhatsApp groups cap at **1,024 members**
   and broadcast lists at **256**, so a community of any size fragments into
   many groups, each with its own drift.
   — *Secondary*: [ZenWeb, "WhatsApp Channels for Business"](https://zenweb.my?p=13171/)
6. **The group punishes the organiser.** One person chases, one person
   collects, one person is blamed when the pitch is double-booked.

The product's answer to each is already partly built: a roster with a capacity
and a waitlist (2), a payment state per player (3), a session record and
standings (4), and a host view (6). The gap is (1) and (5): a *shareable,
single-purpose link* that carries the state, so the group can be pointed at
something instead of asked a question. That is **R2**.

---

## 8. Review psychology: the current design will produce a misleading average

This is the section with the strongest general evidence, and it has direct
consequences for T140–T149 and T180–T185.

- **Reviews are U-shaped, not normal.** Most ratings cluster at 1 and 5; the
  3-star "it was fine" is systematically under-represented, because a neutral
  experience generates no emotional energy to write.
  — *Secondary*: [RatingKey, "The Psychology Behind Customer Reviews"](https://ratingkey.com/blog/the-psychology-behind-customer-reviews);
  [Rate Things, "The Psychology of a Five-Star Scale"](https://rate-things.com/the-psychology-of-a-five-star-scale/)
- **Negativity bias is large and measured.** Unhappy customers are reported at
  **2–5× more likely** to leave a review than satisfied ones (Spiegel Research
  Center is cited at 2–3×; BrightLocal 2022 is cited for a single negative
  review being ~40% more influential than a positive one).
  — *Secondary*: [One Solomon, "How to Actually Read Online Reviews"](https://onesolomon.com.au/how-to-actually-read-online-reviews)
- **The peak-end rule dominates the rating.** People judge an experience by its
  most intense moment and its ending, so the last thirty seconds — the walk off
  court, the score confirmation — matter more than the middle of the session.
  — *Secondary*: [CAN-TAP, "The Psychology of a 5-Star Review"](https://can-tap-verified.com/playbook/psychology-of-a-five-star-review)
- **The intention-action gap is the real enemy.** Roughly **70% of people who
  say "I'll review later" never do**; capture has to happen while the feeling
  is live.
  — *Secondary*, same source.
- **Social proof compounds after ~50 reviews.** Below that threshold, counts are
  too small to read; above it, visible volume itself attracts more reviews.
  — *Secondary*, same source.

**What this means concretely.** A review system that (a) asks days later, (b)
only offers 1–5 stars, and (c) shows a raw mean will:
- under-sample the satisfied majority,
- over-weight the one bad night,
- and show an average that is *lower than the truth and unstable*.

The mitigations that follow are design, not marketing: ask at the moment the
session ends (peak-end + intention-action gap); make the cheapest possible
contribution available (a tap, not a paragraph); never show a mean below a
volume threshold; and make "attended" a fact the system already knows rather
than a claim the reviewer makes.

---

## 9. Benchmarks

### DEUCE League — the closest structural analogue, and the most instructive

*Verified*: [deuceleague.com](https://deuceleague.com/), [league rules](https://deuceleague.com/league-rules), [Malaysia padel page](https://deuceleague.com/padel-league-malaysia)

- Flex league across **tennis, padel and pickleball**, one app, separate
  divisions per sport.
- Divisions of **8–18**, seasons **6–10 weeks**, minimum **6 matches**.
- **DMR** (DEUCE Match Rating) — a single skill number updated after every
  match, used for placement; visible on profiles (e.g. "DMR: 1590, monthly
  change +135").
- **Best-6-results** standings, with a documented tiebreak ladder (head-to-head,
  sets won %, games won %, then alphabetical).
- **In-app chat** for arranging matches, plus a social feed of posts.
- Explicitly targets Malaysia (KL/Selangor) padel, and explicitly positions
  against the WhatsApp group.
- Season 1 pre-season listed as beginning **4 June 2026**; age floor 16.

**What to copy:** the best-N rule (a missed week must not end a season), a
single visible skill number, and a documented tiebreak ladder. All three reduce
support burden and argument.
**What not to copy:** a chat surface. WhatsApp already owns that, and splitting
the conversation is the one thing this audience will not forgive.

### Playtomic — the scale reference

*Verified (app listing)*: **over 1 million players** and **over 16,000 courts**
worldwide, indoor and outdoor, with in-app booking and payment.
— [App Store listing](https://apps.apple.com/cn/app/playtomic-play-padel/id1242321076?l=en-GB);
[Google Play listing](https://play.google.com/store/apps/details?id=com.playtomic&hl=zh_HK)
(4.7★, 101k reviews, 1M+ downloads)

Playtomic's relevance is not its feature set — it is a racket-sport booking
network in a different market. Its relevance is that **court inventory came
first and community came second**. ILWIR's order is the reverse, which is a
defensible difference: the audience here is organised around groups, not around
venues.

### Courtsite — the local facility-side incumbent

*Verified*: Courtsite describes itself as "Malaysia's leading platform
connecting facilities, businesses, and individuals through seamless sports
management", offering 24/7 bookings and business performance tracking for
operators.
— [business.courtsite.my](https://business.courtsite.my/)

Its existence is strategically useful: the venue-management layer is already
solved locally, so ILWIR should integrate with it rather than rebuild court
inventory. Competing on venue software would be competing where the incumbent
is strongest and the audience is not.

### Kotam — not verified

T175 names Kotam as a benchmark. **No primary source was located in this pass** —
no product page, no app-store listing, no press coverage that could be
confirmed as the same product. It is recorded here as a gap.

Nothing in §11 depends on Kotam. Before any decision cites it, someone must
produce a first-party source (the app listing URL or the operator's site), or
the name should be dropped from the benchmark set rather than repeated.

---

## 10. What the Phase D evidence already says about this audience

Not external research, but this repo's own measurements, which belong in the
same document because they are the only first-party audience evidence that
exists:

- **`/` LCP was 2666 ms, with 2364 ms of it in load delay** — the hero `<h1>`
  was gated behind `opacity: 0`. For an audience on mid-range Android over
  mobile data, a slow first paint is the first trust signal, and it was bad.
- **`/leagues` CLS was 0.222** — five cards shifted as their rows resolved. A
  list that jumps while you are reading it reads as unreliable, regardless of
  what it says.
- **`label-content-name-mismatch` was site-wide** (WCAG 2.5.3) — screen-reader
  users were told "Ecosystem region: United States" while the chip said "US".
  An audience that includes older relatives and people using voice control is
  disproportionately affected by exactly this class of defect.
- **`/sessions` INP p98 was 1232 ms** — one tap blocking the main thread for
  over a second, on the surface where a player decides whether to join.

The pattern across all four: the product's *content* was ahead of its
*responsiveness*. For a trust-poor audience, responsiveness is not polish.

---

## 11. Ten recommendations, mapped to tasks

Each is a hypothesis with a stated basis. "Maps to" names the existing task
where one exists; where none exists, the proposal is a **new Phase R task** and
is marked as such.

**R1 — Capture the review at the moment the session ends, in one tap.**
Basis: peak-end rule + the ~70% intention-action gap (§8). The score should be
one tap; text optional. Maps to **T142** (review UI) and **T184** (auto recap on
session end). *New Phase R task:* a post-session one-tap prompt on the session
page, fired on the session-end event rather than on a timer.

**R2 — Make every session a shareable link that carries its own state.**
Basis: WhatsApp reaches 90.7% of the audience and cannot be advertised into;
the group's core failure is that it has no state (§1, §7). The link must show
capacity, price, time and venue without login, and must not require the sharer
to explain anything. Maps to **T083** (share links already exist for hosts) —
*extend to every session*, not just host-created ones. *New Phase R task:*
public session landing with the join CTA above the fold.

**R3 — Treat a sister's attendance as private by default, and make that an RLS
decision, not a settings toggle.**
Basis: §5. Public pages must not project a woman's name or photo alongside a
venue and a time; the roster is visible to the host and to participants.
**This is the one recommendation that should block a launch**, not be scheduled
after it. *New Phase R task* — security + product, needs a named owner.

**R4 — State the refund rule before the payment screen, in one sentence.**
Basis: §3 and §4 — the first-time visitor's real question is "if this is
cancelled, do I get my money back without an argument?" The server already
enforces a refund ceiling (T016); the copy does not say so. Maps to **T016**
(enforcement, done) + *new Phase R task* (surface the rule on the session page
and at checkout).

**R5 — Show member pricing as a line item, never as a surprise.**
Basis: §4 — the fear is being charged a different number than the group was
told. The quote already carries `member_discount_pct` (T010); it must be
visible as its own line before payment. Maps to **T010**.

**R6 — Adopt a best-N-results rule for the Flex ladder.**
Basis: DEUCE's documented best-6 design (§9) and the structural reason leagues
die (§2). A missed week must not make the table unwinnable. Maps to the Flex
ladder work in lane LG (`flex-leagues.functions.ts`); *new Phase R task* if the
current ladder is all-results.

**R7 — One visible skill number per player, and a published tiebreak ladder.**
Basis: DEUCE's DMR and its documented tiebreak order (§9). Both reduce
arguments and support load. *New Phase R task* (rating model), with the
tiebreak ladder as a docs-only follow-up.

**R8 — Make the host's share the primary acquisition loop, and instrument it.**
Basis: §1 — WhatsApp cannot be bought. If every session is a link (R2), then
shares-per-session is the growth metric that matters, and it is measurable
without any ad spend. Maps to **T083** + *new Phase R task* (instrument share →
open → join as one funnel).

**R9 — Never show a review average below a volume threshold.**
Basis: §8 — small-sample means are unstable and negativity-biased. Below the
threshold show the count and the distribution, not a number. Maps to **T140**
(schema/RPCs) and **T144** (recap), and to **T181** (blue tick) as a
trust-without-a-rating alternative.

**R10 — Measure "sessions declined for a prayer conflict".**
Basis: §6 — faith fit is operational, not rhetorical. If the product cannot say
how often a player was blocked by Maghrib or taraweeh, it cannot claim faith
fit. *New Phase R task* (one counter, one dashboard row). Maps to the existing
`nearest_mosque_retry` and prayer-break surfaces (**T083**).

**What is deliberately not recommended:** a chat surface (WhatsApp owns it and
splitting the conversation is unforgivable — §9), venue-management software
(Courtsite owns it — §9), and any "trust score" derived from reviews (it would
inherit every bias in §8 and turn them into a gate).

---

## 12. What would make this research real

The honest gap in this document is that it is **market-level evidence plus
inference**, not audience evidence. Four cheap studies would change that, in
this order of value:

1. **Twelve interviews** with existing players — six men, six women, at least
   four who have stopped attending. The question is not "what features do you
   want" but "walk me through the last time you tried to organise a game and it
   fell apart". This is the study that would confirm or kill §2's social-versus-
   competitive assumption.
2. **A roster-privacy test with sisters**, before R3 is built, not after. Show
   two mock session pages — one with a public roster, one with attendance
   visible only to participants — and ask which one they would join. This is
   cheap and it de-risks the only launch-blocking recommendation here.
3. **A review-timing experiment** on the first 200 completed sessions: prompt at
   session end vs 24 h later. Compare response rate and mean. It tests R1 and R9
   with this audience's own numbers rather than Spiegel's.
4. **A share-funnel baseline** before R2 ships: of sessions shared to WhatsApp,
   how many opens and how many joins today? Without a baseline, R8's success is
   unfalsifiable.

Until at least (1) and (2) exist, this document should be cited as *market
context*, not as *audience research*, in any public or investor-facing claim.

---

## Sources

Verified first-party:

- DEUCE League — <https://deuceleague.com/> · <https://deuceleague.com/league-rules> · <https://deuceleague.com/padel-league-malaysia>
- Playtomic app listings — <https://apps.apple.com/cn/app/playtomic-play-padel/id1242321076?l=en-GB> · <https://play.google.com/store/apps/details?id=com.playtomic&hl=zh_HK>
- Courtsite — <https://business.courtsite.my/>

Secondary (third-party summaries of DataReportal / Spiegel / BrightLocal /
Kahneman):

- Sterrific, "Social Media Marketing in Malaysia (2026)" — <https://www.sterrific.com.my/blog/social-media-marketing-malaysia-ultimate-guide/>
- MediaPlus Digital, "Most Popular Social Media Platforms in Malaysia (2026)" — <https://mediaplusdigital.com.my?p=5330/>
- ZenWeb, "WhatsApp Channels for Business" — <https://zenweb.my?p=13171/>
- ZenWeb, "Digital Marketing Malaysia: The 2026 Playbook" — <https://zenweb.my/blog/digital-marketing-malaysia>
- RatingKey, "The Psychology Behind Customer Reviews" — <https://ratingkey.com/blog/the-psychology-behind-customer-reviews>
- Rate Things, "The Psychology of a Five-Star Scale" — <https://rate-things.com/the-psychology-of-a-five-star-scale/>
- One Solomon, "How to Actually Read Online Reviews" — <https://onesolomon.com.au/how-to-actually-read-online-reviews>
- CAN-TAP, "The Psychology of a 5-Star Review" — <https://can-tap-verified.com/playbook/psychology-of-a-five-star-review>

Not verified, recorded as a gap:

- **Kotam** — no primary source located. See §9.
