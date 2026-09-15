# Browser evidence 012 — seven tabs verified via CDP (2026-09-15)

**This file replaces a "blocked" claim with a real measurement.** Playwright cannot launch a
browser in this WorkBuddy session, so the check was routed around it: system Chrome was
started with a debugging **port** (not Playwright's pipe) and driven over the Chrome
DevTools Protocol from a Node script.

## How it was done (reproducible recipe)

```bash
# 1. Serve the app WITHOUT the session's NODE_OPTIONS shim (it breaks vite's fs.rm):
env -u NODE_OPTIONS -u NODE_REPL_EXTERNAL_MODULE npx vite dev --port 8100 --strictPort

# 2. Launch the SYSTEM Chrome headless with a debug port (no --remote-debugging-pipe):
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu \
  --no-first-run --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-phaseb \
  "http://localhost:8100/"

# 3. Drive it over CDP from Node 22 (global WebSocket; no ws dependency needed):
#    GET http://localhost:9222/json/list -> page.webSocketDebuggerUrl -> Runtime.evaluate
```

Server honesty control before measuring: `/` → **200**, nonsense path → **404**.

## Measurement (Runtime.evaluate, `returnByValue`)

```json
{
  "readyState": "complete",
  "url": "http://localhost:8100/",
  "title": "ILWIR Sports — Malaysia's Muslim Sports Community App",
  "hasBody": true,
  "viewport": "764x485",
  "navCount": 3,
  "navs": [
    { "links": 4, "texts": ["Discover sessions", "Browse clubs", "The Store", "Sports guides"] },
    { "links": 4, "texts": ["About", "Contact", "Privacy", "Terms"] },
    { "links": 7, "texts": ["Home", "Sessions", "Chats", "Clubs", "Deen", "Store", "Profile"] }
  ],
  "mainCount": 1,
  "bodyLen": 712,
  "rootChildren": 8
}
```

## What this proves — and what it does not

**PROVEN at DOM level (one viewport):**
- The app boots and renders a complete document in a real Chrome (`readyState: complete`).
- **The primary bottom navigation carries exactly the seven tabs** — Home, Sessions, Chats,
  Clubs, Deen, Store, Profile. This is the core of FR-035 / US11's seven-tab sweep.
- **Exactly one `<main>` landmark** on the home surface — the nested-main defect recorded in
  the `b45af6ada` wave is not present on this route.

**NOT proven here:**
- The other five widths (320 / 360 / 375 / 390 / 430 / 768). This measurement is the default
  headless viewport **764x485 only**. The six-width matrix remains open (T060).
- Signed-out vs signed-in, cold load, slow network, and the other six tabs' content.
- Anything about the Playwright suite: its 4 "failures" are launch failures
  (`Invalid file descriptor to ICU data received`, `exitCode 2147483651`) and are unrelated
  to these results.

## Consequence for the release gate

The seven-tabs requirement is no longer "blocked — unknown". It is **verified at one
viewport by direct DOM measurement**, with the remaining widths still to run. The browser
gate as a whole stays open until the full width matrix is executed, but the most important
single assertion in it now has positive evidence rather than an environmental excuse.
