#!/usr/bin/env node
/**
 * Phase D session core: disposable PostgreSQL-engine contract, never a live DB call.
 * Executes committed policy/grant/function SQL against deliberately small fixtures.
 * The source-contract Vitest file covers wrappers, QR and projections; focused
 * attendance/join PGlite suites run beside this harness in CI. This fixture is
 * not proof of production grants, live migrations, or multi-connection races.
 */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const root = resolve(__dirname, '..');
const sql = name => readFileSync(resolve(root, 'supabase/migrations', name), 'utf8');
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = sql('20260930103000_session_core_privacy_waitlist.sql');
const policySql = sql('20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql');

function functionBody(source, name, terminator = '$$;') {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(start >= 0, `missing real function ${name}`);
  const end = source.indexOf(terminator, start);
  assert.ok(end > start, `missing function terminator for ${name}`);
  return source.slice(start, end + terminator.length);
}
function policy(source, name) {
  const start = source.indexOf(`CREATE POLICY "${name}"`);
  assert.ok(start >= 0, `missing real policy ${name}`);
  const end = source.indexOf(';', start);
  assert.ok(end > start, `missing policy terminator for ${name}`);
  return source.slice(start, end + 1);
}
async function asCaller(db, role, user, query) {
  await db.exec(`SELECT set_config('test.uid', '${user == null ? '' : uid(user)}', false); SET ROLE ${role};`);
  try { return (await db.query(query)).rows; }
  finally { await db.exec('RESET ROLE;'); }
}
async function denied(db, role, user, query) {
  await assert.rejects(asCaller(db, role, user, query), /permission denied/i);
}
async function main() {
  const db = new PGlite();
  let checks = 0;
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      -- Production also has auth.sessions (GoTrue). Same table name, different
      -- columns: a migration that discovers columns by table_name alone breaks
      -- on the live DB (42703, found 2026-10-02). Keep this decoy.
      CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid, aal text);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
      CREATE TYPE public.app_role AS ENUM ('admin');
      CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club', 'unlisted');
      CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'cancelled', 'completed', 'ended');
      CREATE TYPE public.participant_status AS ENUM ('joined', 'attended', 'left', 'kicked', 'waitlist');
      CREATE TABLE public.sessions (
        id uuid PRIMARY KEY, host_id uuid NOT NULL, title text, visibility public.session_visibility,
        status public.session_status, capacity integer, end_at timestamptz,
        fee_cents integer DEFAULT 0, payment_qr_url text, qr_token text
      );
      CREATE TABLE public.session_participants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
        user_id uuid NOT NULL, status public.participant_status,
        joined_at timestamptz DEFAULT now(), moderation_status text DEFAULT 'active'
      );
      CREATE TABLE public.participant_payments(session_id uuid, user_id uuid, status text);
      CREATE TABLE public.session_chat_messages(id uuid PRIMARY KEY, session_id uuid, user_id uuid, body text);
      CREATE TABLE public.session_invites(session_id uuid, invited_user_id uuid);
      CREATE TABLE public.session_access_requests(session_id uuid, user_id uuid, status text);
      CREATE FUNCTION public.has_role(u uuid, r public.app_role) RETURNS boolean
        LANGUAGE sql STABLE AS $$ SELECT u = '${uid(99)}'::uuid $$;
      CREATE FUNCTION public.has_session_invite(s uuid, u uuid) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
        AS $$ SELECT EXISTS(SELECT 1 FROM public.session_invites WHERE session_id = s AND invited_user_id = u) $$;
      ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.session_chat_messages ENABLE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.sessions TO authenticated;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_participants TO authenticated;
      GRANT SELECT ON public.session_chat_messages TO authenticated;
    `);
    for (const fn of ['is_session_participant', 'is_session_host', 'can_view_session']) {
      await db.exec(functionBody(policySql, fn));
    }
    for (const name of [
      'sessions read public anon', 'sessions read authenticated', 'sessions insert own host',
      'sessions update own host', 'sessions delete own host', 'participants read relevant',
      'participants insert own', 'participants update own or host', 'participants delete own or host',
    ]) await db.exec(policy(policySql, name));

    const unlock = sql('20260515163835_4abc287d-f343-46be-9a8d-1131761563de.sql');
    await db.exec(functionBody(unlock, 'is_session_unlocked', '$function$;'));
    const chat = sql('20260918232631_c79c6632-92fc-4597-8aca-900467f44595.sql');
    await db.exec(functionBody(chat, 'can_chat_in_session'));
    await db.exec(policy(policySql, 'session_chat read participants'));

    await db.exec(`
      INSERT INTO public.sessions VALUES
        ('${uid(1)}','${uid(10)}','Open futsal','public','scheduled',2,now()+interval '1 day',0,'PRIVATE-HOST-QR','PRIVATE-CHECKIN-TOKEN'),
        ('${uid(2)}','${uid(10)}','Private badminton','private','scheduled',3,now()+interval '1 day',0,'PRIVATE-2','TOKEN-2'),
        ('${uid(3)}','${uid(10)}','Cancelled game','public','cancelled',3,now()+interval '1 day',0,'PRIVATE-3','TOKEN-3'),
        ('${uid(4)}','${uid(10)}','Ended game','public','scheduled',3,now()-interval '1 hour',0,'PRIVATE-4','TOKEN-4'),
        ('${uid(5)}','${uid(10)}','Roomy game','public','scheduled',3,now()+interval '1 day',0,'PRIVATE-5','TOKEN-5'),
        ('${uid(6)}','${uid(10)}','Paid game','private','scheduled',8,now()+interval '1 day',1200,'PRIVATE-6','TOKEN-6'),
        ('${uid(7)}','${uid(10)}','Missing end time','public','scheduled',2,NULL,0,'PRIVATE-7','TOKEN-7');
      INSERT INTO public.session_participants(session_id,user_id,status,joined_at) VALUES
        ('${uid(1)}','${uid(10)}','joined',now()-interval '4 hours'),
        ('${uid(1)}','${uid(20)}','attended',now()-interval '3 hours'),
        ('${uid(1)}','${uid(30)}','waitlist',now()-interval '2 hours'),
        ('${uid(2)}','${uid(20)}','joined',now()-interval '2 hours'),
        ('${uid(3)}','${uid(10)}','joined',now()-interval '3 hours'),
        ('${uid(3)}','${uid(31)}','waitlist',now()-interval '1 hour'),
        ('${uid(4)}','${uid(10)}','joined',now()-interval '3 hours'),
        ('${uid(4)}','${uid(32)}','waitlist',now()-interval '1 hour'),
        ('${uid(5)}','${uid(10)}','joined',now()-interval '4 hours'),
        ('${uid(5)}','${uid(41)}','waitlist',now()-interval '2 hours'),
        ('${uid(5)}','${uid(42)}','waitlist',now()-interval '1 hour'),
        ('${uid(6)}','${uid(20)}','joined',now()-interval '3 hours'),
        ('${uid(6)}','${uid(21)}','joined',now()-interval '3 hours'),
        ('${uid(6)}','${uid(22)}','joined',now()-interval '3 hours'),
        ('${uid(6)}','${uid(23)}','waitlist',now()-interval '3 hours'),
        ('${uid(7)}','${uid(10)}','joined',now()-interval '3 hours'),
        ('${uid(7)}','${uid(43)}','waitlist',now()-interval '2 hours');
      UPDATE public.session_participants SET moderation_status='blocked'
        WHERE session_id='${uid(6)}' AND user_id='${uid(22)}';
      INSERT INTO public.participant_payments VALUES ('${uid(6)}','${uid(21)}','approved');
      INSERT INTO public.session_chat_messages VALUES
        ('${uid(101)}','${uid(1)}','${uid(10)}','Public-session chat'),
        ('${uid(102)}','${uid(2)}','${uid(20)}','Private-session chat'),
        ('${uid(103)}','${uid(6)}','${uid(10)}','Paid-session chat');
    `);

    // Actual predecessor migrations act as negative controls. Do not edit them.
    await db.exec(sql('20260922091000_sessions_grant_self_maintaining.sql'));
    // A column added after the predecessor grant must not become public merely
    // because this repair restores the already-approved safe column list.
    await db.exec('ALTER TABLE public.sessions ADD COLUMN internal_note text;');
    assert.equal((await db.query(`SELECT has_column_privilege('anon','public.sessions','internal_note','SELECT') AS allowed`)).rows[0].allowed, false);
    const oldQr = await asCaller(db, 'anon', null, `SELECT payment_qr_url FROM public.sessions WHERE id='${uid(1)}'`);
    assert.equal(oldQr[0].payment_qr_url, 'PRIVATE-HOST-QR'); checks++;
    await db.exec(sql('20260823190500_atomic_waitlist_promotion.sql'));
    const unsafe = await db.query(`SELECT public.promote_next_waitlist_player('${uid(1)}') AS promoted`);
    assert.equal(unsafe.rows[0].promoted, uid(30));
    const overfill = await db.query(`SELECT count(*)::int AS n FROM public.session_participants WHERE session_id='${uid(1)}' AND status IN ('joined','attended')`);
    assert.equal(overfill.rows[0].n, 3); checks++;
    await db.exec(`UPDATE public.session_participants SET status='waitlist' WHERE session_id='${uid(1)}' AND user_id='${uid(30)}'`);
    assert.equal((await db.query(`SELECT public.promote_next_waitlist_player('${uid(7)}') AS promoted`)).rows[0].promoted, uid(43),
      'old promoter admitted a session with no valid end time'); checks++;
    await db.exec(`UPDATE public.session_participants SET status='waitlist' WHERE session_id='${uid(7)}' AND user_id='${uid(43)}'`);
    const selfInsertBeforeRepair = await asCaller(db,'authenticated',40,
      `INSERT INTO public.session_participants(session_id,user_id,status) VALUES ('${uid(2)}','${uid(40)}','joined') RETURNING user_id`);
    assert.equal(selfInsertBeforeRepair[0].user_id,uid(40), 'old RLS permitted self-insertion without the join RPC'); checks++;
    await db.exec(`DELETE FROM public.session_participants WHERE session_id='${uid(2)}' AND user_id='${uid(40)}'`);

    // Apply and replay the proposed forward migration; its preflight fails closed.
    await db.exec(migration);
    await db.exec(migration);
    assert.equal((await db.query(`SELECT has_table_privilege('anon','public.sessions','SELECT') AS allowed`)).rows[0].allowed, false);
    for (const role of ['anon', 'authenticated']) {
      assert.equal((await db.query(`SELECT has_column_privilege('${role}','public.sessions','internal_note','SELECT') AS allowed`)).rows[0].allowed, false);
      checks++;
    }
    for (const role of ['anon','authenticated']) {
      for (const column of ['payment_qr_url','qr_token']) {
        const result = await db.query(`SELECT has_column_privilege('${role}','public.sessions','${column}','SELECT') AS allowed`);
        assert.equal(result.rows[0].allowed, false, `${role} must not directly select ${column}`);
        await denied(db, role, role === 'anon' ? null : 40, `SELECT ${column} FROM public.sessions WHERE id='${uid(1)}'`);
        checks++;
      }
      const safe = await asCaller(db, role, role === 'anon' ? null : 40, `SELECT title FROM public.sessions WHERE id='${uid(1)}'`);
      assert.equal(safe[0].title, 'Open futsal'); checks++;
    }

    // Host, participant, unrelated authenticated visitor, and anon — actual
    // sessions/session_participants RLS under SET ROLE, not a copied predicate.
    const visible = async (role, user, table, session) => (await asCaller(db, role, user,
      `SELECT id FROM public.${table} WHERE session_id='${uid(session)}'`)).length;
    const hostPrivate = await asCaller(db, 'authenticated', 10, `SELECT id FROM public.sessions WHERE id='${uid(2)}'`);
    const playerPrivate = await asCaller(db, 'authenticated', 20, `SELECT id FROM public.sessions WHERE id='${uid(2)}'`);
    const strangerPrivate = await asCaller(db, 'authenticated', 40, `SELECT id FROM public.sessions WHERE id='${uid(2)}'`);
    const anonPrivate = await asCaller(db, 'anon', null, `SELECT id FROM public.sessions WHERE id='${uid(2)}'`);
    const anonCancelled = await asCaller(db, 'anon', null, `SELECT id FROM public.sessions WHERE id='${uid(3)}'`);
    assert.deepEqual([hostPrivate.length, playerPrivate.length, strangerPrivate.length, anonPrivate.length, anonCancelled.length], [1,1,0,0,0]); checks++;
    assert.equal(await visible('authenticated',10,'session_participants',2),1); checks++;
    assert.equal(await visible('authenticated',20,'session_participants',2),1); checks++;
    assert.equal(await visible('authenticated',40,'session_participants',2),0); checks++;
    await denied(db,'anon',null,'SELECT id FROM public.session_participants'); checks++;
    // Preserve observed policy semantics: an authenticated stranger can see a
    // public session's roster; this fixture does NOT claim a private roster.
    assert.equal(await visible('authenticated',40,'session_participants',1),3); checks++;
    // The old RLS self-insert predicate remains, but the client table ACL now
    // denies any direct INSERT. Definer-controlled join/create RPCs remain.
    await denied(db,'authenticated',40,
      `INSERT INTO public.session_participants(session_id,user_id,status) VALUES ('${uid(2)}','${uid(40)}','joined') RETURNING user_id`); checks++;
    await denied(db,'anon',null,
      `INSERT INTO public.session_participants(session_id,user_id,status) VALUES ('${uid(2)}','${uid(40)}','joined') RETURNING user_id`); checks++;
    const outsiderUpdate = await asCaller(db,'authenticated',40,
      `UPDATE public.sessions SET title='Changed' WHERE id='${uid(2)}' RETURNING id`);
    assert.equal(outsiderUpdate.length,0); checks++;
    const hostUpdate = await asCaller(db,'authenticated',10,
      `UPDATE public.sessions SET title='Host edit' WHERE id='${uid(2)}' RETURNING id`);
    assert.equal(hostUpdate.length,1); checks++;

    const messages = async (role, user, session) => (await asCaller(db,role,user,
      `SELECT id FROM public.session_chat_messages WHERE session_id='${uid(session)}'`)).length;
    assert.equal(await messages('authenticated',10,2),1); checks++;
    assert.equal(await messages('authenticated',20,2),1); checks++;
    assert.equal(await messages('authenticated',40,1),0); checks++;
    assert.equal(await messages('authenticated',30,1),0); checks++;
    assert.equal(await messages('authenticated',20,6),0, 'unpaid participant cannot read paid chat'); checks++;
    assert.equal(await messages('authenticated',21,6),1, 'approved participant can read paid chat'); checks++;
    assert.equal(await messages('authenticated',22,6),0, 'moderated participant cannot read'); checks++;
    assert.equal(await messages('authenticated',23,6),0, 'waitlisted participant cannot read'); checks++;
    await denied(db,'anon',null,'SELECT id FROM public.session_chat_messages'); checks++;

    const promote = async session => (await db.query(`SELECT public.promote_next_waitlist_player('${uid(session)}') AS promoted`)).rows[0].promoted;
    assert.equal(await promote(1), null, 'attended player occupies a seat'); checks++;
    assert.equal(await promote(3), null, 'cancelled session cannot promote'); checks++;
    assert.equal(await promote(4), null, 'expired session cannot promote'); checks++;
    assert.equal(await promote(7), null, 'missing end time cannot promote'); checks++;
    assert.equal(await promote(5), uid(41), 'oldest waitlister first'); checks++;
    assert.equal(await promote(5), uid(42), 'one waitlister per free seat'); checks++;
    assert.equal(await promote(5), null, 'full session cannot overfill'); checks++;
    const safeCount = await db.query(`SELECT count(*)::int AS n FROM public.session_participants WHERE session_id='${uid(1)}' AND status IN ('joined','attended')`);
    assert.equal(safeCount.rows[0].n, 2); checks++;

    console.log(`PASS session-core disposable PGlite contract: ${checks} assertions; real policy/grant/promotion SQL; pre-repair QR exposure, attended-overfill and self-insert controls reproduced. Not live DB proof.`);
  } finally { await db.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
