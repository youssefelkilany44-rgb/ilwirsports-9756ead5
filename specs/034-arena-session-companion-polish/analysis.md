# Spec 034 — Preliminary consistency and risk review

## R034-01 Phase D mobile interaction blocker (8 Nov 2026)
- Source: production Playwright 375x812, after eb3bb7c14 deployed; screenshot qa-tools/034-live-screenshots/arena-375x812.png.
- Observed: Page/clock loaded and JS clean; foul increment button was visible in accessibility tree but tap timed out: footer intercepted pointer events. At screenshot y=481 opaque game-length footer began while team cards continued underneath and Start/Reset overlapped team row.
- Severity: P1 functional mobile blocker (foul/red action cannot be tapped in normal layout), not a payment or server-permission failure.
- Root cause: main grid flex-1 shrank below intrinsic content while always-expanded footer consumed ~330px on 375x812; z-10 footer stacked over overflowing controls.
- Remediation: intrinsic-height flex-none main, compact persistent game-length summary and accessible Settings toggle revealing full steppers/presets/buzzer, preventing footer interaction interception. Keep local-only state; do not touch session server API.
- Negative controls: show 0 overflow, footer z-layer and isolated root; at 320/375/493/landscape test clickability, no overlay, settings expansion, Start/Pause/Resume, fouls/red +/- and Undo. Never claim solved from source-only tests or old production HTML.


## 8 Nov additional Arena and chat cross-artifact consistency
- Owner overrides original primary Arena tab: keep seven player tabs and Home/public link; revised spec, plan, tasks and nav tests.
- Pause originally triggered a duration-reset effect on running=false; now uses a deadline helper and explicit duration selection. Regression asserts Pause and Resume across clock changes.
- Direct foul/red increment and decrement bounded to zero, local-only history and Undo Last Event. No official session API.
- Ambient mesh was positioned z=0 with a translucent footer, explaining low-contrast screenshot. Foreground main/footer now have positive z order; sticky header and opaque footer preserve readable text. Actual 320/375/493 and landscape browser proof pending.
- Group chat bubble used 32px AvatarTier, which nests shared noncropping PlayerAvatar. Raised to 40px; real photo device inspection pending.
- Payments WhatsApp stays privacy-gated; platform transactional consent cannot justify host disclosure.
- Lovable bot stripped A-B-A preview storage guard after main push; restored known-good code; focused auth suite 10/10.
- No schema, billing, roster or player mutation. Visual concept is not a production screenshot.


8 Nov annotation cross-artifact analysis (Spec-Kit):
- Avatar: payment console uses raw image; PlayerAvatar uses SmartImage width-only Supabase render transform. Supabase provider default crop documented; use avatar-only square resize=contain and ensure width/height 1x/2x, do not alter store images. Real-device photo comparison pending.
- My Sessions: server previously refused all buckets if membership tier unavailable. Active/Hosting require no paid tier, so restrict only History on outage and return explicit historyUnavailable with no old records; client show retry on grouped query errors, not fake emptiness. Login/auth guards unchanged.
- Weather: add optional real wind_direction_10m degrees (0..360), show where wind comes from, no fabrication on partial data; preserve speed.
- Mosque: existing OSM/Overpass verified named markers and Google fallback, no edit.
- WhatsApp: host-only payment page does not entail exposing player phone. Profile cache excludes phone; whatsapp_preferences is transactional platform messaging opt-in and does not grant a host number disclosure. Need separate explicit per-player host-contact authorization before enabling direct WhatsApp icon. Preserve in-app Chat.
- Manage Session: local contrast/tap and separate communication update action; preserve dirty guard/duplicate prevention and global sheet.
- Store MCP: echo, admin_list_products, admin_store_overview, admin_get_recent_store_errors returned internal failures. All price/shipping writes remain blocked by MCP-only channel.
- Test: focused local pass with 034 tests, avatar, sessions-filter and map. Legacy 015-session-ux slug string assertion stale on origin/main unchanged source; not a new regression. Full TypeScript passed, real-browser and production proof pending.
Architecture: standalone timer and UI are local; session Arena server functions are authoritative. Public route must not import a staff-only data query. Keep /staff/arena permissioned for compatibility and provide /arena for everyone.
Orientation: eight*44px plus gaps exceed 320px. Use a horizontally scrollable main nav with visible Arena near the start, not overlapping undersized buttons; portrait grid reflow.
Offline: current messaging service worker offers only offline.html for disconnected navigations. Scoped Arena document/assets caching is needed for reload, never cache sessions, checkout or private data.
Data truth: no fake mosque, rainfall percentage, scores, attendance or payment. Per-source claims require provider/live proof.
Store: ilwir_sports MCP echo/admin_list_products/host_list_my_sessions failed internally. Never use Lovable SQL or code to change RM35/RM75/RM110 or shipping, by explicit user constraint.
New 7 Nov host-seat issue: Web five-step wizard has HostSeatPicker and post-create claim; MCP create historically only inserted a host roster row. Existing Format editor had Include host toggle but no position picker. The former needs explicit team+slot with confirmation/readback, the latter needs guarded claim and failure copy. Existing session manage update uses set_session_include_host RPC with a parent-row lock; do not introduce a new migration for a duplicate behavior.
Payment image issue: MCP QR tool accepted HTTPS URL only even though server owns image bytes local jsQR verifier. Extend to direct base64 bytes with strict 5 MB limit; do not claim arbitrary personal TnG QR is a valid DuitNow code. Evidence: anonymous /mcp=401 and /.mcp/list-tools=401, OAuth metadata=200. Authenticated connector echo still internal error; no root cause yet.
Open security and quality: isolated signup and live paid join, host/staff approval, actual audio, live mosque POI data, prior 5s HTTP timeouts and CI failures remain P0/P1 acceptance tasks. Reconcile only with evidence.
