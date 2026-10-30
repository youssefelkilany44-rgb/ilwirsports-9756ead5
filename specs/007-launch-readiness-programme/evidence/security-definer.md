# SECURITY DEFINER sweep — evidence record (T042 / FR-033)

**Status: `owner-gated`.** The sweep SQL is authored at `supabase/verify/security-definer-sweep.sql`.
No agent has run it against production, and none will. The owner runs it and returns the output.

## What the owner runs

Run `supabase/verify/security-definer-sweep.sql` in the Supabase SQL editor. The file is read-only
(SELECT only). Blocks 2, 3 and 4 are expected to return **zero rows**. Any row returned is a finding.

| Block | Asserts | Expected |
|---|---|---|
| 1 | Inventory of SECURITY DEFINER functions, owner, `proconfig`, EXECUTE holders | Listing, no assertion |
| 2 | Public SECURITY DEFINER functions with no pinned `search_path` | 0 rows |
| 3 | Public SECURITY DEFINER functions that `anon` can EXECUTE | 0 rows (or a named allowlist, recorded below) |
| 4 | Public SECURITY DEFINER functions that `PUBLIC` can EXECUTE | 0 rows |

## Postgres error codes: map, do not guess

If the owner's run fails, record the code and the message verbatim. Do not infer a cause from a code alone.

| Code | Name | Meaning in this sweep |
|---|---|---|
| `42703` | undefined_column | A column named by the sweep does not exist in this project |
| `42P01` | undefined_table | A catalog or relation is missing in this project |
| `22P02` | invalid_text_representation | A value could not be cast |
| `42501` | insufficient_privilege | The running role lacks catalog access; this is a grant denial, not a code defect |

## Owner output

_Pending. Paste blocks 1–4 here, with the date and the project reference (not a secret)._

## Allowlist (filled only by the owner, with a reason per row)

_None recorded. Until the owner fills this, blocks 3 and 4 must return zero rows._

## Why this stays owner-gated

FR-033 names this sweep as an owner-executed item. The coordinator does not run database
checks against production, and the table of codes above is the only interpretation this record
is allowed to make before the owner returns output.
