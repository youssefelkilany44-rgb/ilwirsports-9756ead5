# Server-side XP total migration proposal

Date: 2026-09-04
Lane: A4 experience
Status: PROPOSED — not applied and not run against live data

The server-side total migration is present at
`supabase/migrations/20260904060000_server_side_xp_total.sql`. It replaces the
browser-side 50,000-row `xp_events` read with `get_my_total_xp()` and grants
execution only to `authenticated`.

Owner action: apply that migration through the approved staging/database
workflow, then promote it after review. A4 did not run `supabase db push`, call
the RPC, or write live data.

After the owner applies it, verify the installed database object with:

```sql
select proname, prosrc
from pg_proc
where proname = 'get_my_total_xp';

select has_function_privilege(
  'authenticated',
  'public.get_my_total_xp()',
  'EXECUTE'
);
```

NOT APPLIED. The migration has no effect until the owner runs it.
