# Discovery brief — authentication and session reliability

**Status:** Draft intake; no runtime fix or completed Phase A claim.

## Problem and priority

The owner reports barriers to signing in or signing up from a session link, a generic session error, a chat message stuck as sending, and a mobile keyboard gap. The supplied photos show those visible states, but not their root causes. Source review also identified a private-invitation analytics exposure path and a preview-auth guard regression. See `EVIDENCE.md` for verified facts and limits.

## Users and outcomes

- **Guest/new member:** create an account or sign in, recover from provider/confirmation failures and return safely to the intended session or invitation.
- **Player/host:** use a role-appropriate session, communicate with truthful delivery states, and complete mobile forms without controls obscuring content.
- **Admin/store staff:** manage existing authorized product, price and payment controls in the application and assistant, with consistent authorization.
- **Release operator:** trace every failure to a requirement and evidence without repeating existing Spec 028 work or misrepresenting deployment readiness.

## Scope

Prioritize authentication, invite privacy and session access; then chat and keyboard recovery; then approved session/store/MCP parity. Preserve existing 028 map, free AQI, prayer and capacity work as dependencies. Include disconnect/reconnect, retries, security, accessibility, localization and real role-scoped testing. New product capabilities are proposals until approved.

## Non-goals and invariants

Do not weaken RLS, expose invitation or login tokens, invent venues or payments, enable live HitPay, create unapproved marketing sends, or claim a service can never fail. Purchases and attendance retain their established authoritative confirmation rules. Do not treat a screenshot, a source implementation, an HTTP response or a local test as full deployed-journey proof.

## Success and uncertainty

Use the measurable acceptance cases in `spec.md`; define the exact keyboard geometry tolerance and supported device matrix during Phase A. Google/Apple provider health, the phone's login failure, the generic session error, the exact keyboard root cause, and the deployed SHA remain unverified.
