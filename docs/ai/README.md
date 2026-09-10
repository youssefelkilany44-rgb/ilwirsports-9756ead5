# ILWIR AI Handoff

Start with `RELEASE-STATUS.md`, then `LUNA-EXECUTION-PACKET.md`. This folder is a portable
source/evidence handoff for the commerce-kernel convergence candidate. It contains no chat
history, bearer token, secret, customer identifier, or production claim.

Candidate: branch `codex/commerce-kernel-convergence-0910`, baseline
`ea6d75d9d2bfdbec2fdf7fc29fe1c5820606df46`. The final local checkpoint is committed and the
remote feature ref is updated only after root verification; remote `main` remains
`8bc6043f6b22ed98c66a5696a962b3d1aa5736cf` for this run.

Local source handles HitPay webhook validation, payment/idempotency durability, membership
activation, signed actions, and the guest payment resume contract. Supabase production state,
HitPay sandbox/live traffic, deployment, Lovable editor state, Publish state, and TestSprite are
separate boundaries described in the status documents. The final local focused gate is 126/126;
production and deployed proof remain owner-gated.
