# Spec 036 — A96 MVP invitation and joined-player ballot authorization

Date: 13 November 2026 MYT. Surface: History > Copy player review invitation.

## Owner request
Preserve the host's existing copy-ready session review invitation and its original +10 review XP / +40 joined-player review-attendance wording. Append an MVP paragraph: joined non-host players may vote for a joined teammate, without QR check-in, while guests, hosts and people who never joined cannot vote. Encourage ineligible people to join a future ILWIR SPORTS session.

## Phase A verified baseline
- GitHub and Lovable source both read 1c24a6c72094dbe4fc8cabec23f1d52cd1fd651d before this change.
- Previously, castMvpVote allowed an arbitrary signed-in public-session visitor because authorization checked nominee but not voter membership; getMvpVoteState.can_vote followed public readability instead of player eligibility. The nominee roll also included a host who seated themself.
- Actual review XP and attendance settlement are separate pathways. MVP engagement XP must not stand in for verified attendance or award reviews.

## Phase B source changes
- Introduce a pure joined/attended, non-host roster eligibility and voter function; remove host from MVP nominations.
- Enforce joined non-host voter eligibility in the server cast endpoint before service-role ballot insertion and XP; retain self-vote, unique-vote, session-end and 48-hour guards.
- Restrict opening the ballot to host or joined player; update can_vote and notifications consistently.
- Append MVP text only to the established host review invitation. Update related review/wrap-up instructions to accurately state eligibility.
- No migration or production data mutation.

## Evidence and remaining gates
- [x] Phase A: current source and bug verified.
- [x] Phase B: code and three focused suites passed 17/17; pure cases include genuine joined/attended, host, waitlist, nonjoined, guest, deduplication.
- [ ] Phase C: TypeScript, session-core check, full guarded review, non-force GitHub push, Lovable source sync and production publish.
- [ ] Phase D: check exact live SHA and genuine joined/host/nonparticipant/guest vote denial, one ballot/48-hour boundary, no duplicate XP, clipboard text and 375px/desktop UX.
- [ ] Full Spec036: all other owner annotations require their own live/authority evidence. Never close everything from this scoped change.