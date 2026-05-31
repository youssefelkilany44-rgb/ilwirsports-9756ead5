# Match Lifecycle — Database Ownership Escalation

The match-lifecycle hardening migration cannot complete because several
objects are owned by the `sandbox_exec` role, and our migration role
(`postgres`) cannot `ALTER` or `CREATE OR REPLACE` over them
(`ERROR 42501: must be owner of ...`).

## Action required from Lovable Cloud support

Run **once, as superuser**, against the project database:

```sql
REASSIGN OWNED BY sandbox_exec TO postgres;

ALTER FUNCTION public.join_session(uuid)                  OWNER TO postgres;
ALTER FUNCTION public.is_session_participant(uuid, uuid)  OWNER TO postgres;
ALTER FUNCTION public.is_session_chat_open(uuid, uuid)    OWNER TO postgres;
ALTER FUNCTION public.award_session_mvp(uuid, uuid, text, text) OWNER TO postgres;

ALTER TABLE public.session_chat_messages OWNER TO postgres;
ALTER TABLE public.session_participants  OWNER TO postgres;
ALTER TABLE public.sessions              OWNER TO postgres;
ALTER TABLE public.xp_events             OWNER TO postgres;
```

## What this unblocks

| Fix ID | Behaviour restored |
| ------ | ------------------ |
| C-1 | `join_session` advisory lock + `FOR UPDATE` — no capacity oversell under 20-user concurrency |
| H-1 | `is_session_participant` recognises `attended` (QR check-in keeps chat access) |
| H-2 | Chat RLS denies writes on cancelled / ended sessions |
| C-4 | `xp_events` + `session_mvp_awards` triggers can fire for achievement unlocks |

Once support confirms, re-run the pending migration in one pass.
