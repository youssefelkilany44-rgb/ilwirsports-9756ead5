# Native acceptance criteria — T064 / FR-031

**Status: `owner-gated`.** No native binary exists in this repository or on the deployed site. The
criteria below are recorded so that no install affordance or store claim is made before they are met.
Nothing in this file is proven.

## What the repository currently ships

- A Progressive Web App. The install sheet is `src/components/PwaInstallSheet.tsx`. Its copy is
  guarded by `src/test/pwa-install-copy.test.tsx` (passes), which forbids App Store, Play Store,
  APK and "download the app" wording (see `evidence/` T063 notes).
- `capacitor.config.ts` is present in the repository. No native build was produced or verified here.

## Acceptance criteria that must be met before any native claim

| Criterion | Evidence required | Status |
|---|---|---|
| Verified push delivery on a real device | A delivered push to a physical iOS and a physical Android device, with the delivery record (not a log line) | `owner-gated` — not attempted |
| Deep linking into the native shell | A tapped link opens the intended route on each platform | `owner-gated` — not attempted |
| Camera and QR check-in on real devices | A QR scan on each platform reaches the check-in mutation and the result is shown | `owner-gated` — not attempted |
| A store listing or binary | A signed build installed from the store or a side-loaded test channel | `owner-gated` — no build exists |

## Rules

- A claim of "native app" or "download" stays out of copy until a signed binary passes every row above.
- The PWA copy guard is the only automated control here. It is a wording check, not a device check.
- Evidence for each row is recorded against the deployed SHA, as the other 007 evidence files do.

## Owner decisions needed

1. Whether a native build is in scope for this programme at all (the spec treats it as owner-gated).
2. Which store accounts and signing identities are used. These are not in this repository and were not requested.
