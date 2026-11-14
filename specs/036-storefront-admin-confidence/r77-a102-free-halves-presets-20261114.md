# Spec036 R77 — A102 FREE Split-Halves clarity and regression recovery (14 Nov 2026 MYT)

## Owner clarification
"Mode can be free also ... full flexibility." A host can turn ON Split-Halves in Step 2 and offer 1H/2H/FULL packages at **RM0.00**. Splitting playing time and charging players are separate concepts. A fully free split match must not require any QR, receipt or Pay at Venue payment; a fully paid match displays per-player package prices using the host's ONE reusable static QR. Both use the same lineup package and half-count/bench workflow. Staff availability remains separately OFF until staff switches it on; per-session mode defaults OFF even when staff availability is ON.

## Verified source and production truth
- R76 code already allowed all-free packages. The production `validate_split_halves_tiers` function returned TRUE for `{1:0,2:0,3:0}`, TRUE for `{1:700,2:1300,3:1800}` and FALSE for mixed `{1:0,2:1300,3:1800}` on 14 Nov 2026; query was SELECT only. Zero active Split-Halves sessions.
- Existing server `createSessionCore` only requires host-owned QR when `fullCents > 0`. The QR attestation server checks `fullAmountCents > 0` before decoding. This means all-free is a valid path with zero payment requirement, subject to normal player profile/access rules.
- R77 UI adds a one-tap **Make all free** action preserving the offered segments, lineup and minutes note and not mutating paid inputs, and separate free/paid information panels with truthful QR/cost explanation.
- R77 restores an outdated test that incorrectly expected the global compiled source gate to be false. Correct rule: code released with staff policy OFF and each new session OFF.
- Free/paid *mixed within the same session* is **not** claimed supported. It requires individualized payment-state and eligibility redesign plus safe DB migration, not just relaxing the validator. Keep the accessible warning before submit; do not silently create wrong payment state.

## Release evidence
- Focused first pass: 44/44 in five suites passed (config, wizard, payments, QR attestation, disposable database).
- Run full session contract, 8GB protected pre-push guard, GitHub PR and Lovable import/deploy. No local Vite build per repo release law.
- Important: Before R77, source SHA a54b281b matched Lovable's imported source, but public `x-deployment-id` was still 9222e8e0... (older), NOT c500f77f nor 01e6647b. Never mark Phase D until exact new deploy observed. Do not enable staff feature, test with synthetic real payments, or label mixed free/paid as done.
