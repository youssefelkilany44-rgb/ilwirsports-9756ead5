# Visual / UX Findings — ILWIR SPORTS (designer)

**Target:** CANDIDATE `http://127.0.0.1:5199` build `3beb04faa` (branch `codex/release-accelerator-0922`)
**Reference:** PREVIEW `14cc53caf` — **BLOCKED (auth-gated)** · BASELINE `ilwirsports.app` `fe319cb6d` — public, reference only
**Engine:** Playwright full `chromium-1243` (headless-shell is broken on Windows — ICU fd error)

---

## Headline

The candidate's **brand execution is strong and on-contract** on public screens — obsidian base, restrained emerald primary, gold accent, clear hierarchy, premium tone, and *no horizontal overflow at any viewport*. The blockers are **not** aesthetic: the build is running **without Supabase env config**, which breaks every data-dependent route and, worse, drops a **dev error overlay into the shipped UI** that covers content and leaks internal implementation identifiers (server-fn IDs, component names, env var names).

> Brand contract verdict: **no cyberpunk drift, no excessive-glow, no generic-AI-template look** on public screens. One watch item (STORE hero neon glow, D13). The only off-brand *colour* in the app is the red debug overlay (D2) — which should never ship.

> **Corrections after qa-lead cross-review (applied):**
> - The `_serverFn/eyJ…` string is **not a JWT/secret** — it is the TanStack Start server-function ID (base64url of `{"`); 0 three-segment JWTs found. D2 is filed as **internal-identifier disclosure**, not a credential leak.
> - The dev overlay is **deterministic 5/5** on anonymous-401 routes (`/clubs`, `/notifications`, `/tournaments`), **0/5** on `/login` — not "intermittent". My lone `/login` sighting was during the dev-server crash window.
> - **D1 is a CODE defect — a nondeterministic PDP data path — NOT env flapping and NOT config instability.** Evidence (team-lead + qa-lead): a **single server process (PID 15280, no restart)** and an **unchanged `.env`** (mtime `2026-09-22 06:11:05`; `SUPABASE_SERVICE_ROLE_KEY` count = **0** in both candidate and workspace `.env` — the key was never in the file, only in `.env.example`) across ALL windows. So no human/config action occurred. Repeated loads return one of three states: **success** (public-catalogue path, no key needed), **error-boundary** (admin client throws, `<ProductDetail>`), or a **silent stuck-loading skeleton** (0 console errors, never resolves — most user-hostile). Root cause (qa-lead): a public-catalogue vs admin-client **race**; the missing key only triggers the error-boundary branch. Distribution: W1 = 2/4/2, W4 = 2/4/2 (identical); W2 = 3 success/0 error-boundary/2 stuck; my W3 = 6/6 error-boundary (an error-boundary-heavy stretch). The only stable statement is the **distribution**, not any single rate. My 10 PDP captures (4×W1 + 6×W3) all landed on error-boundary draws. **Harness question closed:** qa-lead proved W2 ran on the **same instance** (`127.0.0.1:5199` — `lib.cjs` is the single URL source; `_portprobe.txt` shows 5199 is the only local host:port literal across all 18 scripts), so the separate-instance alternative is dropped.

---

## Defect table

| ID | Sev | Surface | Viewport | Expected | Actual | Evidence | Target |
|----|-----|---------|----------|----------|--------|----------|--------|
| D1 | **P0** | PDP (+ STORE when admin path taken) | all | Product page renders gallery/title/price/Buy Now | **Nondeterministic data path (CODE):** repeated loads return success (public catalogue) / error-boundary "This piece hit a snag" (0 imgs, no Buy UI; `SUPABASE_SERVICE_ROLE_KEY` missing, `<ProductDetail>`) / silent stuck-loading skeleton. Distribution W1=W4=2/4/2; W2 3/0/2; my W3 6/6 error-boundary | `w2-pdp-load1-error-boundary.png`, `evid-err-pdp-390.png`, `cand-pdp-320.png`, `ix-pdp-390.png` | candidate |
| D2 | **P0** | CLUBS, NOTIFICATIONS, TOURNAMENTS (+ PRODUCT/STORE in W3) | all | No dev UI shipped; errors styled on-brand | "BACKEND ERRORS · N" overlay (≤414px) covers content; discloses internal identifiers `_serverFn/eyJ…` (**server-fn IDs, not tokens**), `<ProductDetail>`/`<PromoBanner>`, env names, 401/RLS hints; off-brand red. **Deterministic 5/5 on 401 routes**; 0/5 on /login | `evid-err-clubs-390.png`, `evid-err-store-390.png`, `w2-clubs-375.png`, `cand-clubs-320.png` | candidate |
| D3 | P1 | PDP, LOGIN | all | Persistent bottom nav | `hasNav=false` — no bottom nav; PDP is a dead-end | `cand-pdp-*.png`, `ix-pdp-390.png` | candidate |
| D4 | P1 | global fixed nav | all | Respects `env(safe-area-inset-bottom)` | computed `padding-bottom:0px`; labels only **8px** above bottom → iOS home indicator overlaps | `interaction-raw.json`, `ix-safearea-390.png` | candidate |
| D5 | P1 | LOGIN inputs | mobile | ≥16px input font | inputs **14px** → iOS auto-zoom on focus | `interaction-raw.json`, `ix-login-390.png` | candidate |
| D6 | P1 | HOME, STORE, SESSIONS | mobile | Bottom spacer ≥ nav height | `main padding-bottom:0px`; content clipped by 75px fixed nav | `cand-home-320.png`, `cand-store-320.png` | candidate |
| D7 | P2 | HOME, SESSIONS, CLUBS | mobile/tablet | FAB must not obscure copy | "Ask" FAB (75×44) overlaps paragraphs/stat cards | `cand-home-390.png`, `cand-sessions-390.png` | candidate |
| D8 | P2 | STORE, SESSIONS, COMPETE | all | No mid-word clipping | Clipped: product title (136/64), "Stacks…" (196/151), "GOLDEN WEEK" (118/107), "Real weekly picks…" (226/107), "Tennis · Padel…" (292/236) | `matrix-raw.json`, `cand-store-390.png`, `cand-sessions-390.png` | candidate |
| D9 | P2 | header locale | all | Audience-appropriate default; no emoji icon | Shows "🇺🇸 US" — US default on Malaysia-first app; emoji-as-icon | `interaction-raw.json`, `cand-home-320.png` | candidate |
| D10 | P2 | focus states | desktop | Visible, branded focus ring | browser-default `outline:auto 1px` — unbranded/thin | `interaction-raw.json` | candidate |
| D11 | P2 | nav active accent | mobile | Consistent accent | **UNVERIFIED** — gold on /clubs vs emerald elsewhere in screenshots; computed sampling ambiguous | `cand-clubs-320.png` vs `cand-store-320.png` | candidate |
| D12 | P2 | desktop | 1366/1920 | Nav adapted to wide | full-width bar, tabs clustered in ~430px centre, large empty areas | `cand-home-1366.png`, `cand-home-1920.png` | candidate |
| D13 | P2 | STORE hero | all | Restrained emerald/gold; no excessive glow | "SIGNAL JERSEY" neon-green lightning glow — **brand-drift watch** | `cand-store-390.png` | candidate |
| D14 | P2 | PDP media | all | AVIF ladder images load | every `*.avif` fails `net::ERR_BLOCKED_BY_ORB` (cross-origin from ilwirsports.app) → silent PNG fallback; AVIF path dead (visually invisible) | `cand-pdp-320.png` | candidate |

---

## Measured (hard numbers)

- **Horizontal overflow:** `scrollWidth == clientWidth` on **every** captured viewport/screen (`ov=0`). ✅
- **Bottom nav:** height **75px**, flush at viewport bottom (`bottom offset = 0`), `padding-bottom = 0px`.
  - Tab size: **44×60 @320**, 52×60 @390, 88×60 @768/1366 → **meets 44px min**; labels legible at 320. ✅
- **Ask FAB:** 75×44, `min-height:44px` ✅; ~13px above nav.
- **Header:** sticky, 57px.
- **main padding-bottom:** 0px (vs 75px nav).
- **Focus ring:** `outline auto 1px rgb(246,245,241)`.
- **Login inputs:** 14px.
- **Scroll restore after back:** 600 → 600 ✅.
- **Body:** `rgb(7,7,7)`; font `"DM Sans", ui-sans-serif, system-ui`.

---

## Brand conformance — passes

- Obsidian base + emerald primary CTA + gold accent, consistent across HOME/STORE/SESSIONS/CLUBS/COMPETE/768/1366.
- DM Sans; clear type hierarchy; emerald/gold eyebrows; gold as accent, never body text.
- 7-tab nav (HOME SESSIONS CHATS CLUBS DEEN STORE PROFILE) with labels at 320; active state marked `aria-current=page`.
- Zero horizontal overflow anywhere; tablet/desktop keep a centred max-width column without hierarchy collapse.
- The *designed* PDP error state ("This piece hit a snag" + Try again / Browse the store) is on-brand — the off-brand part is only the dev overlay on top of it.

---

## Blocked / not done

- **PREVIEW unreachable** (auth-bridge) → no preview visual diff.
- **CHATS / DEEN / PROFILE auth-gated** on candidate → captured `/login` instead.
- **PDP gallery / fullscreen viewer / variants NOT RELIABLY TESTABLE** — PDP state is draw-dependent and nondeterministic on an unchanged server (three states: success / error-boundary / silent stuck-loading); my 10 PDP captures (4×W1 + 6×W3) all hit the error-boundary draw.
- **iOS safe-area insets** inferred (no Simulator), not device-measured; **keyboard-on-Chats** not testable (auth-gated); **viewer Escape/back** not testable (PDP non-deterministic).
- Candidate dev server **crashed mid-audit** (502 / ERR_CONNECTION_REFUSED, no LISTENING socket) after `/tournaments` + `/store`, then self-recovered — same as qa-lead observed.

**Note:** several matrix "clip" hits were sr-only spans (clientWidth=1) and are discounted; the `over` hits were decorative glows and horizontal scroll rails (intentional) — both excluded from the defect list.
