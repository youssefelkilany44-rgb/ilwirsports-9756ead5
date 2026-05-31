# Database Recovery Runbook

Order of operations for restoring the project database after the
`sandbox_exec` ownership incident.

## 1. Generate the recovery checklist

```bash
npm run db:checklist
```

Outputs JSON + CSV + Markdown to `/mnt/documents/`. Inspect the
`Summary` and `Blocked migration categories`.

## 2. Run the migration preflight

```bash
npm run db:preflight -- --tables=achievements,email_send_log,sessions,session_participants,session_chat_messages,xp_events
```

Fails if any target table is still owned by `sandbox_exec`, has zero
policies, or is missing API grants.

## 3. Ownership reassignment (support / elevated DB role)

The Lovable Cloud `postgres` role does NOT have privileges of itself
(`Only roles with privileges of role "postgres" may reassign objects to it`),
so reassignment must be done by Lovable support with a superuser
connection.

Companion SQL: `docs/support/reassign-sandbox-owned.sql`

Once support runs it, re-verify locally:

```bash
ALLOW_OWNERSHIP_REASSIGN=1 npm run db:reassign-owned -- --execute
# After: sandbox_relations and sandbox_functions should both be 0
```

## 4. Rerun blocked migrations

In order:

1. Cloud Emails setup (Cloud → Emails → Rerun Setup).
2. RLS policy restore migration (299 policies from `/tmp/schema.sql`).
3. Match lifecycle hardening migration.

## 5. Verify role behaviour

```bash
npm run verify:db-roles
```

Exercises anon, authenticated (normal + admin), and service_role
against representative tables.

## 6. Final DB health report

```bash
npm run db:health-report
```

Confirms zero `sandbox_exec` ownership, total policy count restored,
and no remaining blocked-migration categories.
