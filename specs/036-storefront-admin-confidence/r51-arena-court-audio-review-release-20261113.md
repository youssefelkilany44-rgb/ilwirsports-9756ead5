# Spec 036 R51 — A82 court audio, A89 copy, release and phase ledger (13 Nov 2026 MYT)

Source of truth: earlier A01–A95 annotations remain in tasks.md, owner-91-annotations-20261112.md, and owner-95-annotations-20261113.md. This R51 does not duplicate an owner annotation.

## Phase A — observation and evidence
- [x] R50 GitHub main release 7d5a7a4253c97c05865ee7fb5bf3939040f4816c confirmed remotely; Lovable source import at same SHA.
- [x] Golden service-only SQL migration applied after rolled-back dry-run, under 8s lock. Role check: service=true, authenticated=false; non-Golden test session returns zero.
- [ ] The Lovable deploy request 2074a715-1c2b-4b8c-a671-9895378bb70f returned pending; no definitive custom-domain SHA or changed UI proof yet. Live version.json reports build=unknown. Do not equate source import with hosted release.
- [x] Public 390/853/1280px 15-route scan: all HTTP 200, no horizontal overflow; /store produced a React hydration #418 error once on 390px. REPRODUCE before opening a separate code change.
- [x] Public review page still showed older wording and missing Pro ring during this scan; pending publish may account for it.
- [x] Arena shared Web Audio already used three long 1.2s full-time signals with 0.35s gaps and a bounded EQ/compressor; native speechSynthesis volume was already 1 (hardware/OS maximum).
- [x] External engineering review: MDN Web Audio output and DynamicsCompressorNode, MDN SpeechSynthesisUtterance volume range 0–1, ISO 7731 spectrum recommendation (audible signals 500–2500 Hz, two components often 500–1500 Hz), IEC 60268-16:2020 speech transmission index, NIOSH safe exposure caution. No browser code can guarantee more SPL than a phone speaker is physically able to emit.

## Phase B — current isolated R51 implementation
- [x] Shared countdown beep is now two tones approximately 720–1444Hz for 10 through 1 (simple midrange + harmonic), with 180ms gentle envelope and existing compressor. Muting still silences it; both Arena routes reuse shared engine.
- [x] Standalone removed its extra 30% countdown volume reduction; existing user slider and silence controls stay authoritative.
- [x] Added opt-in Test final ×3 button to simulate real 3×1.2s ending blast at selected volume. Shown with hearing-safe external-powered-speaker guidance, not an impossible 'sound barrier' promise.
- [x] Fixed nine review locales (27 strings) still claiming QR is the only way to get attendance XP; descriptions now reflect genuine joined non-host review +40 attendance XP and +10 review XP, hosts/guests/waitlist excluded.
- [x] Fixed outdated owner-policy unit tests rather than regressing the live A89 trigger. First failing test run isolated a test mock issue and stale rule expectations; second focused test run 16/16 PASS.
- [ ] Real court device tests (Android/iOS/Windows; handheld and external speaker, indoor/outdoor noisy baseline, subjective intelligibility, clip/pause/mute), Chrome media playback unlock and offline local voice availability.
- [ ] If owner requests a PA system, recommend using powered external speaker; no software promise of arbitrary loudness, Dolby Atmos processing or unsafe SPL.

## Phase C — release gates (current R51)
- [ ] Scope code-review and full 8GB TypeScript, protected main guard in fresh branch; do NOT run local build per AGENTS.md.
- [ ] Non-force GitHub main merge/push, confirm remote head, Lovable source/build/publish, route probes and UI copy.
- [ ] Verify current R50 custom-domain deployment before attributing visible changes to R51.

## Phase D — real-world acceptance
- [ ] Offline standalone /arena load, 10→0 count audible on target devices, full-time exactly 3 long blasts, pause/stop/reset nonduplication, test final button.
- [ ] Source-checked public review membership ring and nine-language earned XP copy.
- [ ] Golden scheduler select credible public future session by region without invented geography; review-attested +60 Golden bonus idempotence, tier extras and moderation reversal remains an OPEN edge case.
- [ ] Confirm Search Console index coverage and AdSense decisions from external source, not the internal 16/15 checker.
- [ ] R51-F1 /store 390px hydration error #418: reproduce, isolate SSR mismatch and fix if persistent.

## Core workstream sequence A–D
- **A: Audit and deduplicate** A01–A95 against live production evidence, label regressions and superseded requirements.
- **B: Implement** shared root-cause changes per group (sessions/attendance/reviews; arena; articles/SEO; storefront/admin), with focused negative/positive tests.
- **C: Release safely** security diff, database preflight, protected GitHub fast-forward, Lovable import/build/publish.
- **D: Prove** real signed-in/free/paid/mobile/desktop flows, cron telemetry, Google Search Console status, payment/XP idempotency and inaccessible/private controls.
