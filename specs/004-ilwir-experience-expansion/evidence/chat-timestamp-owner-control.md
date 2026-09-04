# Chat timestamp owner control

Date: 2026-09-04
Lane: A4 experience
Status: PROPOSED — not applied and not run against live data

## Finding

The inbox sorts direct messages by `dm_threads.last_message_at` and chooses the
latest session-DM message by `created_at`. The three message tables currently
have `created_at timestamptz NOT NULL DEFAULT now()`, but a default does not
reject an explicit client-supplied value. The client send paths omit the field,
but a caller can still submit a future value unless the database owns it.

Relevant paths inspected:

- `src/routes/dm.$userId.tsx` inserts `dm_messages` without `created_at`.
- `src/routes/sessions_.$sessionId.dm.$participantUserId.tsx` inserts
  `session_dm_messages` without `created_at`.
- `src/routes/sessions_.$sessionId.chat.tsx` inserts
  `session_chat_messages` without `created_at`.
- `src/lib/session-dm-inbox.ts` uses `created_at` to select the newest message.
- The `dm_touch_thread()` trigger copies `NEW.created_at` into
  `dm_threads.last_message_at`.

This explains the observed future row: the application does not intentionally
write a future timestamp, but the database default is permissive when a caller
does provide one. That permits ordering manipulation by any caller who can
insert a message.

## Owner-run SQL proposal

The exact migration proposal is:

`supabase/migrations/20260904070000_server_owned_chat_timestamps.sql`

It installs one `SECURITY DEFINER` trigger function on all three message
tables. Inserts overwrite `NEW.created_at` with `clock_timestamp()`. Updates
that attempt to change `created_at` raise `created_at is server-owned`.

The owner should apply it only through the approved migration workflow in
staging first. It intentionally makes historical/backfill inserts receive the
insertion time; if preserving historical timestamps is required, the owner
must use a separately authorized backfill procedure before enabling the trigger.

## Staging control after application

Run the following read-only trigger inspection as the owner:

```sql
select event_object_table, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in (
    'dm_messages_server_created_at',
    'dm_messages_server_created_at_update',
    'session_dm_messages_server_created_at',
    'session_dm_messages_server_created_at_update',
    'session_chat_messages_server_created_at',
    'session_chat_messages_server_created_at_update'
  )
order by event_object_table, trigger_name;
```

Using a disposable authenticated QA thread (`<qa-thread-id>`,
`<qa-user-id>`) in staging, attempt an insert with
`created_at = clock_timestamp() + interval '26 days'`. Verify that the stored
row is within five seconds of the database clock and that
`dm_threads.last_message_at` equals the stored timestamp. Then attempt to
update that row's `created_at`; the update must fail with
`created_at is server-owned`.

No live insert, update, delete, or migration application was performed by A4.
