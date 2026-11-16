# Spec036 R175 / G5 / owner A116 — distinguish map from broad discovery

Date: 16 November 2026 MYT. A116 is an **existing owner annotation**, not a new owner ID. Its verbatim complaint appears in `owner-a112-a120-20261115.md`: home `OPEN DISCOVERY MAP` and `DISCOVER ILWIR` look redundant; icon and purpose ambiguous. The broader A117–A120 location/map/pulse work remains separately open.

## Phase A (current source, not assumed)
- Home hero `src/routes/_tabs.index.tsx` had two separate links but similar labels. Emerald Radar primary goes to `/sessions/map`; plain gold secondary goes to `/discover`. No duplicate destination, but the purpose is not obvious at a glance.
- Seven localized values in `src/lib/i18n.tsx` shared the same abstract "discovery" language. Original UI label copied from this language. The homepage source still contained both on 16 Nov before patch.
- R100/R101 already touched map pins, city switching and GPS text; this slice must not rewrite or falsely close A117 blank tile quality, A118 stats card, A119 pulse, A120 GPS-off status.

## Phase B — narrow source implementation
- English hero: primary **Explore Session Map** (location-first session discovery), secondary **Browse Sports & Clubs** (browse by category and community).
- Keep existing URLs, 44px tap targets, roles/feature gates, color hierarchy and data fetch unchanged. Add a decorative aria-hidden Compass glyph to the gold secondary browse link, distinguishing it from the emerald Radar session-map link.
- Update labels consistently in the seven current app locales (English, Malay, Arabic, Indonesian, Turkish, Urdu, French). Preserve aria-label lead-with-visible-text contract and existing descriptive sublabel.
- Add regression ensuring distinct destinations/icons and seven localized nonidentical descriptive labels. Avoid a risky new map provider/API/tile library or a fabricated "nearby" claim when GPS is disabled.

## Release checklist
- [ ] Two tests, TypeScript/appropriate protected guard, diff review.
- [ ] Separate PR after R174 auth restored on GitHub main; reconcile any new Lovable bot commits and preserve protected auth marker.
- [ ] Lovable imports exact merged source; publish and verify `x-deployment-id` live.
- [ ] Guest/mobile 320/375/505/desktop verifies both links fit, distinct destinations and accessible labels. Real map tile/provider/marker/back button acceptances remain independent.
- [ ] Mark A116 source done only after merge, A116 live UX accepted only after browser evidence. A117–A120 remain OPEN.
