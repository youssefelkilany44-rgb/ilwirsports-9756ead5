# Automation Doctrine — Release Extract

- GIT ≠ LIVE. A pushed SHA is only source evidence.
- Verify with live/provider/browser evidence where required; green mocks alone do not prove runtime.
- Fail closed and never fabricate users, sessions, money, inventory, delivery, notifications, or analytics.
- Owner-gated: production migrations, publishing, live HitPay, mass messaging/email, destructive production mutations.
- One source of truth per invariant: server prices, RLS authorization, provider payment truth, canonical notification ladder.
- Study first; two repeated failures invalidate the hypothesis.
- Use one bounded task packet at a time, then verify and record evidence.
- Marketing recommendations never auto-publish; faith content and modesty requirements remain protected.
