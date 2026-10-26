---
name: owner-decided-dont-reask
description: "Once Yusuf has given a blanket decision (e.g. \"apply all migrations/SQL files\"), act on it — never re-ask per item"
metadata:
  node_type: memory
  type: feedback
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-24T09:22:22.283Z
---

When Yusuf gives a blanket instruction ("apply all the migrations, all the SQL files", "fix all now"), it covers every
item in that class. Do not come back with per-item yes/no questions. If one item is unsafe as written, fix it so it is
safe, then apply it, and report what was done — decide, don't ask.

**Why:** 2026-10-24 he got frustrated ("why you still asking, didn't you understand all previous messages") after I
asked yes/no on the season-close cron although he had already said apply all SQL files. He has worked four months on
this and expects details from earlier messages to be remembered and acted on.

**How to apply:** before asking any question, re-read his earlier messages in the session and the bus files
(PHASE_C3_QUEUED_REQUESTS.md). Ask only for things he truly has not decided (new money/legal/identity facts).
Related: [[phase-c-queue-2026-10-24]].
