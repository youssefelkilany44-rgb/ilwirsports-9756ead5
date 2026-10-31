# Spec 028 — Owner input (verbatim, do not drop)

Sources: `latest context.txt` (LC), `zzzzzzzzzzz … Unified Multi-Rail … Plan.txt` (UP), `zzzzzplan context.txt` (PC), `zzzzzzzzzzthestore and payments and sessions.txt` (SPS), `PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.md` (TPL), Notion chat 2026-10-31 (NC).

## Standing rules
- "append-only convergence", "no fake green", "no client-side money truth", "remote truth wins". (NC, Sept)
- "STOP EXPANDING THE PROCESS" · "STORE FIRST, THEN COMPLETE THE APP." (NC)
- "Never convert CODE_READY into VERIFIED without runtime evidence." (NC)
- "NO tests, e2e, __tests__, *.test.*, *.spec.*, Storybook, vitest, playwright, analytics, CI, docs. Zero tolerance" (SPS) — reconciled by owner answer: "The newer zero-test/zero-doc rule overrides the older test steps; proof is runtime and database evidence." (LC) and "analytics stays, but as live SQL over existing commerce data — no new tracking SDK, test suite, or documentation" (LC).
- Payment authority answer: "Extend existing HitPay tables (Recommended)" (LC).
- Never build locally. Never regenerate Arabic, logos, faces or product geometry. Never commit `skills-external.zip`. (NC/LC)

## Store & sessions
- Store and sessions must be "most accurate and live 24/7 no errors and backend and frontend becuase they are most crucial parts". (LC)
- "use experts please must experts and skills". (LC)
- Admin should feel like a "real live dashboard". (LC)
- TikTok / Shopee exports "with photos and photo links" — must match the owner's downloaded templates exactly. (LC)
- Multi-rail: HitPay (FPX / Card / QR) + DuitNow manual + WhatsApp order; sandbox/live dual secrets; domain matrix; realtime rails; DuitNow OCR; "Approve & Fulfil" / "Reject with Note"; Master Telemetry Header; "Saved to encrypted vault". (UP/SPS)
- Buyer journey strings: chips All / Physical Gear / Digital Drills / Community Free / Member Exclusive; sizes S M L XL Custom; "Notify Me"; "100% Halal Manufacturing · Tested by High-Performance Athletes · Deen First"; "Pro Member 15% Savings Applied + 50 Honours Points Earned" (example — real numbers come from the server quote). (SPS)
- Order states: Pending → Paid → Manufacturing/Printing Locked → Packed → Shipped (J&T tracking) → Delivered; ding + flash on new orders; packing slip with QR. (SPS)
- MCP: 5 new tools (advanced product, attach video, pillar copy, broadcast launch, store analytics). (SPS)
- Arena / host: bench SUB, Quick Kickoff "3 of 10 checked in · Kickoff in 20 mins" [Launch Arena] [Scan Player QR], poll → WhatsApp share "_No ego. Just ILWIR._". (SPS)

## Comms
- "WhatsApp: once connected, automatically send the review link to the phone numbers of people who participated in the session." (LC)
- Other AI review, adopted: "Tighten the marketing section so email and WhatsApp campaigns require documented opt-in, honor opt-outs, and include safe preview and approval steps". (LC)
- FCM: "we do have Android studio… desktop iOS… do deep search". (LC)

## MCP control
- Full MCP control of sessions as host / player / admin / staff, "with the staff links also". (LC)

## Process
- Phase C must be cheap: read only handoff/diffs, apply the migrations from the last 3 days / week / 4 months, push, then Phase D. "phase D has not been started at all… phase D determines whether we want to start the phase A B C D again". (LC)
- "live prayer overpass pro but try some bug calls"; "T038 live". (LC)
- Journey acceptance matrix Guest / Free / each tier; inspect real repo + MCP tools with file-level evidence; flag assumptions; separate live-testing phase. (LC, other-AI review adopted)
- 2026-10-31 (NC): "make sure there is experts and the skills to use" · implementer "is like a cheaper LLM" so guide everything · "tell it to find automatically also while implementing to find experts and the skills" · "no errors and future proof" · "luxury UI/UX designs with micro animations … ILWIR SPORTS eulogy, five pillars" · give Phase B start, Phase C and Phase D prompts (cheap variants too) · "gentle workflow on the PC" · put files on the repo · "spec 028" · "use all connector ilwirsports and lovable and github".

## Amendment A1 — owner message 2026-10-31 17:28 MYT (NC), key lines verbatim
- "There is memberships and there is boost products. There is the Flex League and the Team League. They are HitPay payments. The boost XP, the memberships, the Flex League, and the Team League, they are HitPay payments."
- "But for PDF, on the store thing, PDF physical and PDF and physical, PDF and physical and free products. That's all the physical and digital products on the store."
- "Digital products meaning whether adding a PDF or kind of digital products there, whether adding a link ... famous digital products ... any type of digital product, right? Whether photo or whether a PDF or a link or a code or anything. So these ones ... are with HitPay, with WhatsApp, with DoItNow [DuitNow] QR OCR."
- "make sure every product on the store, whether physical or digital ... have a toggle for HitPay or WhatsApp or DoItNow QR OCR."
- "I also have full control of DoItNow QR. I can upload any DoItNow QR OCR. So double check on that."
- "Update the spec only. Do edit. Don't delete anything." · "Double make sure that what I've said already before, everything is there."
- Opening words "for crypto application" are read as "for the payment application" (speech-to-text). No crypto rail is added; see A1 §Q1.
- "implementing the tax" is read as "implementing the tasks".
Full detail: `amendments/A1-rail-scoping-digital-qr.md`.


---
## Amendment A2 (2026-10-31 17:49 MYT)
Verbatim: "flex league and team league can be through duitnow ocr or whatsapp or hitpay so make sure toggle also works form stand alone toggle ok but memeberships and boost xp products not only hitpay and all live and fast sycronised please instant ok backend and frontend ok"
Reading: leagues open (3 rails, standalone toggles); memberships + boosts HitPay only (Q6); instant sync everywhere.
