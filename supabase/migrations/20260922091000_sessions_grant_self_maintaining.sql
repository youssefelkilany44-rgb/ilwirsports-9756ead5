-- ============================================================================
-- sessions read boundary — column allowlist, qr_token EXCLUDED (Astra P1).
--
-- HISTORY
--
--   * 20260526194109 / 20260702061659 granted TABLE-wide SELECT on sessions
--     and thereby re-exposed the check-in token qr_token.
--   * 20260914200000 re-revoked the column and routed token reads through the
--     authorization-checked SECURITY DEFINER accessor get_session_qr_token.
--   * 20260915063958 revoked the TABLE grant and re-granted an explicit COLUMN
--     LIST built at apply time from information_schema (all columns except
--     qr_token). That is the current effective (and SAFE) boundary.
--
-- THE DEFECT THIS FILE FIRST SHIPPED (now repaired)
--
--   The original body of THIS migration was:
--
--       GRANT SELECT ON public.sessions TO anon, authenticated;
--       REVOKE SELECT (qr_token) ON public.sessions FROM anon, authenticated, public;
--
--   and claimed "no privilege widened". That claim was FALSE. PostgreSQL
--   evaluates column privileges and table privileges as INDEPENDENT ACL
--   entries (see PostgreSQL docs 5.8 "Privileges": a table-level SELECT
--   "allows SELECT from any column"). A later column-level REVOKE removes only
--   the column ACL entry; it does NOT subtract a column from an existing
--   TABLE-level grant. So under that body qr_token remained selectable
--   wherever RLS permitted the row, and RLS is a ROW boundary, never a COLUMN
--   secrecy mechanism.
--
--   Reproduced on a disposable postgres:16 before this repair:
--       has_column_privilege('anon','public.sessions','qr_token','SELECT') = true
--       SET ROLE anon; SELECT qr_token FROM public.sessions;  -> LEAKED
--
-- THE FIX
--
--   Do NOT grant table-level SELECT. Grant SELECT on an explicit COLUMN LIST
--   generated at apply time from information_schema, EXCLUDING qr_token. No
--   table-wide grant exists at any point, so there is no table privilege for a
--   column REVOKE to fail to subtract from. The column REVOKE is kept as a
--   belt-and-braces assertion (and to neutralise any pre-existing table ACL on
--   a database that arrived here from the older, unsafe lineage).
--
--   This mirrors the 20260915063958 convention. It is intentionally NOT
--   "every future sessions column is automatically public": a future column
--   could itself be sensitive, so new columns must be consciously classified
--   safe/private. Security wins over automatic readability.
--
-- AUTHORIZED QR PATH (unchanged, does not need column SELECT)
--
--   get_session_qr_token(uuid)      SECURITY DEFINER, authorization-checked
--   consume_attendance_challenge(…) SECURITY DEFINER
--   mint_attendance_challenge(uuid) SECURITY DEFINER
--   checkin_with_qr_self(uuid,text) SECURITY DEFINER
--   Because these run with the definer's privileges, removing caller column
--   SELECT on qr_token does not affect the legitimate host/scanner flow.
--
-- SAFETY
--
--   * No table-level SELECT for anon/authenticated on public.sessions.
--   * qr_token NOT selectable by anon, authenticated or PUBLIC.
--   * Safe columns remain selectable subject to RLS (row visibility governs).
--   * RLS policies untouched.
--   * Re-runnable (GRANT/REVOKE are idempotent fixed points).
--   * No history edited (this migration was never applied anywhere).
-- ============================================================================

revoke select on public.sessions from anon, authenticated;

do $$
declare
  cols text;
begin
  select string_agg(format('%I', column_name), ', ' order by ordinal_position)
    into cols
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'sessions'
     and column_name <> 'qr_token';

  if cols is null or cols = '' then
    raise exception 'sessions column allowlist empty — refusing to grant';
  end if;

  execute format('grant select (%s) on public.sessions to anon, authenticated', cols);
end $$;

-- Belt-and-braces: assert the token column is not selectable even if a
-- pre-existing table ACL survives from the older lineage.
revoke select (qr_token) on public.sessions from anon, authenticated, public;
