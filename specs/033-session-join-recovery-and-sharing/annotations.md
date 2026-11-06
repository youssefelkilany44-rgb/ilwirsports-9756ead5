# Screenshot annotations — ILWIR SPORTS Android

These observations come from the 8 user-uploaded screenshots in display order, not authenticated server telemetry.

1. Empty Pick Your Spot pitch: right wing and bench available, mobile sheet tall; no share prompt. Preserve premium pitch UI.
2. Create-session Basics: fixed green Next bar overlays form while keyboard open; focus usability P1.
3. Right Wing selected with 2 teammates: Could not join just now / Nothing was held. Phone/category prompt did NOT appear. P0.
4. Left Wing selected, other avatars visible: same generic join failure. P0.
5. Defender selected on otherwise empty pitch: same join failure despite visible open slot. P0.
6. Ask ILWIR voice selector: long unfiltered names and raw locale codes (BS_BA_#CYRL etc.) near bottom composer. P1.
7. Create session title focused: keyboard and fixed Next bar overlap sport controls. P1.
8. Right Wing selected on empty pitch: Confirm works visually; join transition broken. P0.

Code map:
- src/components/lineup/PickSpotSheet.tsx: free RPC and paid boolean failure; profile callback missing.
- src/routes/sessions.$sessionId.tsx: doJoin has PHONE_REQUIRED/CATEGORY_RESTRICTED sheets, but picker error collapses and position intent is lost.
- src/lib/lineup/lineup.server.ts: fromRpcError preserves machine codes.
- src/components/sessions/AddPhoneToJoinSheet.tsx, SetCategoryToJoinSheet.tsx: existing profile completion UI.
- src/components/sessions/CinematicPaymentStage.tsx: QR/receipt/venue choices exist below page, not a next-step modal.
- src/components/sessions/HostToolsSection.tsx: ShareLineupButton host-only.
- src/components/lineup/YoureInSheet.tsx and src/lib/external-open.ts: native WhatsApp sharing and group copy logic.
- src/routes/sessions.new.tsx: sticky Next; src/components/ask-ilwir/FloatingAskPill.tsx: voice picker.

Important: screenshots establish a join failure, not the server root cause. Missing profile fields are the owner's plausible diagnosis; verify with isolated test fixture before claiming production proof. No private phone or email is recorded here.

## Browser annotated screenshots — follow-up comments 1–15 (7 Nov 2026)

Source screenshots show 329–493px mobile viewport and the real page state; they do not verify provider uptime or the viewer's GPS.

1/11: 24° Cloudy weather badge is too translucent and covers map detail. Improve contrast and relocate.
2: 2 km/h wind chip too dim and intrudes map content.
3/12: feels 29°, humidity 95% chip too dim and crowded.
4: Venue map must show real marker, nearby verified mosques and consent-based GPS route.
5: Mosque directory outage in map; Google Maps fallback is SEARCH, not a verified nearest mosque.
6: Nearest mosque second outage notice; combine status or show last verified data/age.
7: Outdoor air status unavailable; do not portray it as safe, and show true pollutants only when sourced.
8: Indoor/outdoor guidance differs. Indoor travel weather is relevant; indoor air is unknown without sensors.
9: Retry appears inert; make action and outcome visible, rather than silent remount.
10: Pivot should display ST and rest of futsal lineup two-letter abbreviations; keep backend slot keys.
13: Map OpenStreetMap credit overlaps map content; restyle while preserving mandatory linked attribution.
14: Selecting Defender should visibly highlight chosen slot and match 'Take Defender?' question with optional motion.
15: Mosque markers visible by default as soon as verified data exists; do not invent names or positions.

No external photos are treated as authoritative coordinates.
