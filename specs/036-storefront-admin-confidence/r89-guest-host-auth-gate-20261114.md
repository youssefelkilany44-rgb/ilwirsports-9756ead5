# Spec036 R89 — guest host-wizard hydration gate (follow-on G1 A110/A111)

14 Nov 2026 MYT; **no new owner annotation**. Phase D negative test from R88 after production deployment `eeee9c9f-7514-4f14-bc5f-b075e80d7370` at 320/375/491/853.

## Phase A
- R88 PR #63 merged GitHub main 750c7e1a2a7aa5e31ac4a11741bed9d58b353aed; exact Lovable source published to both domains HTTP200. Guest smoke 27/27 PASS, signed-in Chrome /sessions/new and /sessions?tab=mine at 320,375,491,853 HTTP200, no JS exceptions, no horizontal overflow.
- One guest negative check **FAILED**: signed-out direct /sessions/new HTTP200 still visibly rendered wizard at 375; path did not redirect despite `beforeLoad: requireAuthClient`. Root route helper intentionally returns early on SSR (no localStorage) and a client hydrate path may reuse SSR-loaded route without rerunning beforeLoad. The server still denies unauthenticated create via middleware; however private host-editor presentation is wrong.
- Not the same as failure of authenticated host create or proof of payment/FCM real delivery. Do not confuse a guest UI gate with server permission.

## Phase B
- Keep existing `beforeLoad` and server authenticated create RPC exactly unchanged.
- Wrap existing editor in a tiny client auth component: SSR shows a neutral `Checking your account…` state; client subscribes to canonical auth changes and waits for `authBoot.authConfirmed`, not merely its 900ms timeout. Only a provider-confirmed user can open the wizard. Provider-confirmed anonymous redirects to login with original `/sessions/new` destination; still-unknown boot offers a manual Sign in option rather than falsely logging out a slow-but-signed-in user.
- Preserve all legacy form steps, saved drafts, split mode, QR, fees, live payments, hooks, MCP, host status; no backend or DB writes.
- Existing 027 unit tests extended with authenticated boot mock and negative guest shell/redirect assertion.

## Release gate
- [x] A: guest route failure proved in production browser; no separate screenshot ID.
- [x] B: narrow outer client gate implementation + negative test.
- [ ] C: full focused tests, tsc, protected guard, reviewed PR/merge and exact Lovable two-domain publish.
- [ ] D: Chrome guest must route to login with no wizard; signed-in wizard must still open 320/375/491, no JS/overflow; 27/27 public smoke; true host-created session and original failed-request root remain OPEN independent R88 acceptance.
