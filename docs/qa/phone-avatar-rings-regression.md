# Phone / Avatar / Rings — Regression QA Checklist

Run before shipping changes that touch:
- `src/components/identity/PlayerAvatar.tsx`
- `src/components/identity/AvatarTier.tsx`
- `src/components/identity/TierName.tsx`
- `src/lib/phone-input.ts`
- Profile hero / TopBar surfaces

## Automated coverage

| Suite | File | What it locks |
| --- | --- | --- |
| Avatar layout invariants | `src/test/player-avatar-layout.test.tsx` | rounded-full, object-cover, tier ring classes |
| Ring surfaces | `src/test/player-avatar-rings.test.tsx` | Correct ring per tier on admin/blocked/arena/city surfaces |
| Responsive avatar | `src/test/profile-avatar-responsive.test.tsx` | LV badge + verified tick scale by `size` |
| Breakpoint snapshots (NEW) | `src/test/phone-avatar-rings-breakpoints.test.tsx` | DOM snapshots for avatar + ring + phone parsing at 320/390/1280 |
| Phone parsing | `src/test/phone-input.test.ts` | libphonenumber E.164 gate |
| Profile visual regression | `src/test/profile-visual-regression.test.tsx` | Hero / stat tiles / CTA |

Run: `bunx vitest run src/test/phone-avatar-rings-breakpoints.test.tsx`

Update snapshots intentionally with `bunx vitest run -u <file>` and diff-review the `__snapshots__` folder.

## Manual matrix

Test on real devices where possible. Otherwise DevTools device emulation.

### Viewports
- iPhone SE (320 px)
- iPhone 13 (390 px)
- Pixel 7 (412 px)
- Desktop (1280 px+)

### Avatar states

| State | Expected |
| --- | --- |
| No avatar URL | Initials fallback centered, no broken image icon |
| With avatar URL | Image fills ring, `object-cover object-center`, no crop bias |
| tier=free | Subtle `ring-white/10` |
| tier=plus | Gold ring with slow sheen |
| tier=pro | Holographic conic ring |
| tier=elite | Gold ring + 👑 marker above |
| Reduced motion | All ring animations halt |
| `verified` | Blue tick renders after name via `TierName` |
| `level` present + size ≥ 56 | LV badge visible bottom-right |

### Ring regression

- Ring stays circular at all sizes (no oval on 320 px).
- Ring width does not clip on TopBar in 320 px.
- Elite crown does not overlap notifications bell at 320 px.

### Phone input states

| Input | Country | Expect |
| --- | --- | --- |
| `+60179242617` | any | valid |
| `0179242617` | MY | valid, normalizes to `+60179242617` |
| `+60123` | any | invalid |
| `+15551234567` | any | valid US |
| `+441134960000` | any | valid GB |
| `not a number` | any | invalid |
| empty | any | invalid |

Verify:
- Edit phone in Profile → save succeeds without SMS verification.
- Country selector switch re-validates.
- Error toast is human-readable, not a raw parser message.

## Telemetry sync check (Connect / Locale / Companion)

After any change to Ask ILWIR:
1. Open `/ask-ilwir/connect` in two tabs → confirm both flip to "Connected" via `BroadcastChannel` within 2 s.
2. Change app locale → confirm `FloatingAskPill` speech recognizer + synth pick the new BCP-47 (see `docs/qa/ask-ilwir-voice-locale.md`).
3. Toggle companion expand → reload → state persists (see `docs/qa/ask-ilwir-companion-prefs.md`).
4. Trigger a walkthrough deep link → `walkthrough.cta_click` breadcrumb appears in `/api/public/log-error` payloads.

## Sign-off

- [ ] Automated suites above are green.
- [ ] Manual matrix executed on ≥ 320 / 390 / 1280 px.
- [ ] No new snapshot diffs unless intentional (and reviewed).
- [ ] Telemetry breadcrumbs observed for connect / locale / companion.
