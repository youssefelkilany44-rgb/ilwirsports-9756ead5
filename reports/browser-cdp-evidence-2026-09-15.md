# Browser evidence 012 — six-width DOM matrix via CDP (2026-09-15)

**This replaces a "blocked" claim with measurement.** Playwright cannot launch a browser in
this WorkBuddy session, so the checks were routed around it: the system Chrome was started
with a debugging **port** (not Playwright's pipe) and driven over the Chrome DevTools
Protocol from a Node 22 script (global `WebSocket`, no dependency).

## Reproducible recipe

```bash
# 1. Serve the app WITHOUT this session's NODE_OPTIONS shim (it breaks vite's fs.rm):
env -u NODE_OPTIONS -u NODE_REPL_EXTERNAL_MODULE npx vite dev --port 8100 --strictPort

# 2. System Chrome, headless, with a debug PORT (never --remote-debugging-pipe):
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu \
  --no-first-run --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-phaseb \
  "http://localhost:8100/"

# 3. Drive over CDP: /json/list -> page.webSocketDebuggerUrl -> Runtime.evaluate
#    Per width: Emulation.setDeviceMetricsOverride -> Page.navigate -> wait -> evaluate
```

Server honesty control before measuring: `/` → **200**, nonsense path → **404**.

## Result — six widths, home surface

| Width | Tabs | Labels | Horizontal overflow | `<main>` | readyState |
|---:|---:|---|---:|---:|---|
| 320 | **7** | Home, Sessions, Chats, Clubs, Deen, Store, Profile | **0 px** | 1 | complete |
| 360 | **7** | same | **0 px** | 1 | complete |
| 375 | **7** | same | **0 px** | 1 | complete |
| 390 | **7** | same | **0 px** | 1 | complete |
| 430 | **7** | same | **0 px** | 1 | complete |
| 768 | **7** | same | **−6 px** (no overflow) | 1 | complete |

## What this proves

- **The seven-tab primary navigation renders at every required width**, 320 through 768,
  with the exact expected labels in the exact expected order. This is the core assertion of
  FR-035 / US11 and the "375px is a first-class target" bar.
- **No horizontal overflow at any width** — 320/360/375/390/430 measure exactly 0 px of
  overflow, 768 measures −6 px. The earlier wave's 320px store findings do not reproduce on
  the home surface.
- **Exactly one `<main>` landmark at every width** — the systemic nested-main defect
  recorded in the `b45af6ada` wave is absent here.
- The document reaches `readyState: complete` at all six widths, so this is not a
  half-rendered measurement.

## What this does NOT prove (stated so it is not over-read)

- **Only the home surface.** The other six tabs, the store journey, PDP, cart, checkout,
  sessions, clubs, tournament and admin surfaces were **not** measured in this pass.
- **Signed-out only.** Cold load, signed-in, slow network, offline and retry states were not
  exercised.
- **Not the Playwright suite.** Its 4 "failures" are launch failures
  (`Invalid file descriptor to ICU data received`, `exitCode 2147483651`) and are unrelated
  to these numbers; they must not be read as defects, and these numbers must not be read as
  a Playwright pass.
- Touch-target sizes, focus order, contrast, RTL and reduced-motion were not measured here
  (that is the a11y portion of T063).

## Consequence for the release gate

The browser gate moves from "blocked, unknown" to **the seven-tab requirement verified at
all six required widths, with zero overflow and a single main landmark**. What remains is
route coverage beyond the home surface and the signed-in/slow-network variants.
