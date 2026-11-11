# Google Analytics linkage audit (read-only, no changes)

## Findings
- Connection "Thomas's Google Analytics" (Browser tracking / Measurement ID, direct to Google, not via gateway): **not linked to this project** (`is linked to project: no`, `linkable: yes`, `has access: yes`). Matches the "No linked projects" label.
- The site already sends data to GA4 on its own: `src/routes/__root.tsx` line 471 hardcodes `gtag('config', 'G-275K6EML37')` (ends ML37, same ID). It loads after consent-mode defaults (tests `adsense-consent-mode-ordering`). That's where the page_view events in the "ILWIR SPORTS" property come from.
- No code reads `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`. Linking would only add that value to the project settings. It installs no tag and sends no events by itself.

## Safe action (only if wanted)
1. Recommended: do nothing. Tracking already works, and linking isn't required for the existing tag.
2. If the owner wants the connector linked for tidy records: link the existing connection (no new one). Keep the hardcoded tag as the only gtag loader. Never add the connector's sample gtag init code. Two `config` calls for one ID can double-count page_views.
3. Optional later code change (needs approval): swap the hardcoded ID for the linked value in that same snippet. Keep it as a single loader and keep consent ordering.

## Verification after any link
- The live page source should contain exactly one `googletagmanager.com/gtag/js` and one `config` for G-275K6EML37.
- GA4 Realtime should show one page_view per navigation.
