# Owner Request Ledger — ILWIR

Standing record of what the owner has asked for, so no agent has to ask him to
repeat himself. **Every agent: read this before planning work.** Update the
status column in place; never delete a row. Companion to `AGENT_RESUME_GUIDE.md`.

Statuses: `DONE` (in main + evidence) · `LIVE` (verified on ilwirsports.app) ·
`WIP` · `TODO` · `OWNER` (only the owner can do it) · `BLOCKED`.

Nothing is `LIVE` until the owner Publishes. A push is not a release.

---

## A · Sharing

| # | Request | Status | Note |
|---|---|---|---|
| A1 | og:image must work on WhatsApp shares | DONE `f6f2a6cef` | 14 raster 1200x630 cards; SVG endpoints are dropped silently by every crawler. Hub route heads UNVERIFIED until Publish (loaders need service keys). |
| A2 | Per-page distinctiveness, not one house image | DONE `f6f2a6cef` | Per-sport cards on sport + sport-city hubs, clubs, tournaments. |

## B · Clubs — the owner's #1 complaint ("freaking mazes")

| # | Request | Status | Note |
|---|---|---|---|
| B1 | Delete the 72 legacy club rows — they are tests | OWNER | Prod data. `sessions.club_id`, `tournaments.club_id`, `club_members` reference them. |
| B2 | Delete the `klklkk` test tournament and junk `klllll...` club | OWNER | Prod data. |
| B3 | The 64 international club pages are SEO, **keep them** — but they are not real clubs and must not read as official | TODO | Owner explicitly said keep. They need a distinct presentation from real, member-led clubs. |
| B4 | Redesign the Clubs tab head to toe — contrast, clarity, professional | TODO | Feature flag `clubs` is currently OFF. |
| B5 | Research how famous apps + Malaysian sports apps do clubs | TODO | Sportall named by owner. |
| B6 | Deep input/output logic for clubs | TODO | |

## C · Ask ILWIR companion

| # | Request | Status | Note |
|---|---|---|---|
| C1 | Make it feel alive — responsive, thinking, human | TODO | |
| C2 | Verify it actually works | TODO | |

## D · /connect (AI assistant connector)

| # | Request | Status | Note |
|---|---|---|---|
| D1 | No back arrow on /connect | TODO | Same class as the back-nav gaps already fixed elsewhere. |
| D2 | Connector settings should route into Ask with chat open | TODO | |
| D3 | chatgpt.com / claude.ai links are refused in-app (`ERR_BLOCKED_BY_RESPONSE`) | TODO | Both sites send frame-ancestors/XFO. Must open in a real external browser tab, as other apps do. |
| D4 | Clear, automatic MCP setup guidance | TODO | |
| D5 | Show connected assistants under Connected accounts | TODO | |
| D6 | Connect/disconnect status control, clearer + higher contrast | TODO | |

## E · Community Builder (profile)

| # | Request | Status | Note |
|---|---|---|---|
| E1 | Invite link must track the **current** hosted/joined session, not a stale one | TODO | Owner's own words: it is showing an old session. |
| E2 | Share activity should tie to the session actually being shared | TODO | |

## F · Store — owner is about to swap live keys

| # | Request | Status | Note |
|---|---|---|---|
| F1 | No errors on a real order | TODO | Re-verify end to end before keys change. |
| F2 | Successful payment shows an accepted state, fast and responsive | TODO | |
| F3 | Swap HitPay live keys | OWNER | Keep sandbox until the owner does this. |

## G · Admin

| # | Request | Status | Note |
|---|---|---|---|
| G1 | Every admin tab audited for real input/output logic | TODO | Owner: "feels like dead tabs". |
| G2 | Add **user** recent activity to the admin dashboard | TODO | Today only admin activity is shown. |
| G3 | The user map is dead — asked for before, still not working | TODO | Repeat request. Verify before claiming. |
| G4 | Use spec-kit (constitution/specify/plan/tasks/implement/analyze) for the admin audit | TODO | |

## H · Content, SEO, GEO, AEO

| # | Request | Status | Note |
|---|---|---|---|
| H1 | Run the AI article agent — articles table has 0 rows | TODO | `sitemap-articles.xml` is a valid but empty urlset. |
| H2 | SEO + GEO + AEO review | TODO | |

## I · Compete

| # | Request | Status | Note |
|---|---|---|---|
| I1 | Arena, leagues, team leagues, tournaments, staff — audit + 30-day trend research | TODO | |
| I2 | Test leagues + test accounts for singles / doubles / team / tournament | TODO | Vault has only 2 QA accounts, both Pro. |
| I3 | Session create / host / share walkthrough | TODO | Needs a signed-in session. |

## J · Design

| # | Request | Status | Note |
|---|---|---|---|
| J1 | Light mode: contrast + clarity across every screen in the owner's screenshots | TODO | |
| J2 | Put the dark/light toggle on the Profile tab for easier access | TODO | |
| J3 | Apply the better-ui / apple-design method (token discipline, contrast as a requirement) | TODO | |

## K · Skills / MCP

| # | Request | Status | Note |
|---|---|---|---|
| K1 | MCP skills for admins **and** users | TODO | |
| K2 | Product-import skill: add a product from ChatGPT, generate product photos + brand | TODO | Importer backend already exists — do not rebuild it. |

## L · Standing rules the owner has set

- Record requirements here; never ask him to repeat himself.
- Keep looping; report at the end of each sweep.
- Verify with a live render, not green tests alone.
- Say plainly what is NOT done.

---

## Owner-gated blockers (no agent can clear these)

1. **Publish** — nothing above reaches customers without it.
2. Delete the legacy club rows / test tournament (B1, B2).
3. Swap HitPay live keys (F3).
4. Provision Free-tier and Elite-tier QA accounts (I2).
