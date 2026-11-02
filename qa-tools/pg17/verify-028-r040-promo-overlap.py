"""Disposable PG17 proof for R028-40 promo reservations and metadata merges.

Uses the checked local qa-tools/pg17 cluster, a unique database, and two real
psql connections for each lock test. It never connects to a configured remote DB.
"""
import os
import re
import socket
import subprocess
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

repo = Path(__file__).resolve().parents[2]
external_pg = repo.parent / "qa-tools" / "pg17"
default_data = (external_pg / "data").resolve()
requested_data = os.environ.get("ILWIR_QA_PGDATA")
expected_data = Path(requested_data).resolve() if requested_data else default_data
initdb = external_pg / "package" / "pgsql" / "bin" / "initdb.exe"
psql = external_pg / "package" / "pgsql" / "bin" / "psql.exe"
pg_ctl = external_pg / "package" / "pgsql" / "bin" / "pg_ctl.exe"
pg_isready = external_pg / "package" / "pgsql" / "bin" / "pg_isready.exe"
db = "qa_s040_" + uuid.uuid4().hex[:12]
port = 0
env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
env["PGOPTIONS"] = "-c statement_timeout=15000"
env["PGCLIENTENCODING"] = "UTF8"


def args(database):
    return [str(psql), "-XqAtw", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", str(port), "-U", "postgres", "-d", database]


def sql(statement, database=None, app=None, expected=None):
    proc = subprocess.run(
        args(database or db),
        input=statement,
        text=True,
        encoding="utf-8",
        capture_output=True,
        env={**env, "PGAPPNAME": app or db},
        timeout=22,
    )
    if expected:
        assert proc.returncode and expected in proc.stderr, (proc.returncode, proc.stdout, proc.stderr)
    elif proc.returncode:
        raise RuntimeError(proc.stderr)
    return proc.stdout.strip()


def overlap(first, second, first_as_service_role=True):
    app_a = db + "_a"
    app_b = db + "_b"
    a = subprocess.Popen(
        args(db),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        bufsize=1,
        env={**env, "PGAPPNAME": app_a},
    )
    try:
        a.stdin.write("BEGIN;\n")
        if first_as_service_role:
            a.stdin.write("SET ROLE service_role;\nSET request.jwt.claim.role='service_role';\n")
        a.stdin.write(first + ";\n\\echo TX_A_READY\n")
        a.stdin.flush()
        for line in a.stdout:
            if line.strip() == "TX_A_READY":
                break
        else:
            raise RuntimeError(a.stderr.read())

        with ThreadPoolExecutor(1) as pool:
            future = pool.submit(sql, second, None, app_b)
            for _ in range(100):
                waiting = sql(
                    "select count(*) from pg_stat_activity where application_name='" + app_b + "' and wait_event_type='Lock'",
                    db,
                    db + "_observer",
                )
                if waiting == "1":
                    break
                if future.done():
                    raise AssertionError(("second connection did not block", future.result()))
                time.sleep(0.04)
            else:
                raise AssertionError("second connection did not wait on the row/event lock")

            a.stdin.write("COMMIT;\n\\q\n")
            a.stdin.flush()
            assert a.wait(timeout=8) == 0, a.stderr.read()
            return future.result(timeout=10)
    finally:
        if a.poll() is None:
            a.kill()
        a.wait()


FIXTURE = r"""
CREATE TYPE public.notification_category AS ENUM (
  'system','session_reminder','host_op','club','tournament','mvp','weather',
  'admin_broadcast','promo','security','achievement'
);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, timezone text);
CREATE TABLE public.profiles_private (
  id uuid PRIMARY KEY,
  notif_promos boolean,
  notif_minimal_mode boolean,
  notif_quiet_start time,
  notif_quiet_end time,
  reminder_timezone text,
  notif_ignored_streak integer,
  notif_sessions boolean,
  notif_clubs boolean,
  notif_achievements boolean,
  notif_drops boolean
);
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  body text,
  link text
);
CREATE TABLE public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  notification_id uuid,
  category public.notification_category NOT NULL,
  priority smallint NOT NULL DEFAULT 5,
  dedup_key text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  skipped_reason text,
  campaign_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE public.push_campaigns (
  id uuid PRIMARY KEY,
  deep_link_target jsonb
);
CREATE TABLE public.notification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  campaign_id uuid,
  dedupe_key text,
  category text,
  status text NOT NULL DEFAULT 'delivered',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.products (
  id uuid PRIMARY KEY,
  metadata jsonb,
  faq jsonb,
  pillars jsonb
);
"""


def setup_roles():
    for role in ("anon", "authenticated", "service_role"):
        exists = sql("select count(*) from pg_roles where rolname='" + role + "'", "postgres")
        if exists != "1":
            option = " BYPASSRLS" if role == "service_role" else ""
            sql("CREATE ROLE " + role + option, "postgres")


def fixture_user(user_id):
    return f"""insert into public.profiles(id,timezone) values ('{user_id}','Asia/Kuala_Lumpur');
    insert into public.profiles_private(id,notif_promos,notif_minimal_mode,reminder_timezone,notif_ignored_streak)
    values ('{user_id}',true,false,'Asia/Kuala_Lumpur',0);"""


def service_call(statement):
    return sql("SET ROLE service_role; SET request.jwt.claim.role='service_role';\n" + statement)


def reservation_row_query(user_ids, event, source="campaign_dispatch", campaign="null", require_drops="false"):
    ids = ",".join("'" + user_id + "'::uuid" for user_id in user_ids)
    return (
        "select (item->>'user_id')||'|'||"
        "(case when (item->>'allowed')::boolean then 't' else 'f' end)||'|'||(item->>'reason') "
        "from jsonb_array_elements(public.reserve_promo_delivery_slots(ARRAY[" + ids + "],'" + event + "','" + source + "'," +
        campaign + "," + require_drops + ")) item"
    )


def main():
    global port
    runs_dir = (external_pg / "runs").resolve()
    create_new = requested_data is not None
    reuse_initialized = os.environ.get("ILWIR_QA_PGDATA_REUSE_INITIALIZED") == "1"
    if reuse_initialized and not create_new:
        raise RuntimeError("initialized-directory reuse requires an explicit ILWIR_QA_PGDATA path")
    if create_new:
        if not expected_data.is_relative_to(runs_dir):
            raise RuntimeError("new PostgreSQL data directory must be under qa-tools/pg17/runs")
        if reuse_initialized:
            if not expected_data.name.startswith("r040_storelaunch_consent_"):
                raise RuntimeError("refusing reuse outside the explicitly named R040 consent proof directory")
            if not expected_data.is_dir():
                raise RuntimeError("initialized data directory is missing: " + str(expected_data))
            version_file = expected_data / "PG_VERSION"
            if not version_file.is_file() or version_file.read_text(encoding="ascii").strip() != "17":
                raise RuntimeError("refusing initialized-directory reuse unless PG_VERSION is exactly 17")
            if (expected_data / "postmaster.pid").exists():
                raise RuntimeError("refusing initialized-directory reuse while postmaster.pid exists")
        elif expected_data.exists():
            raise RuntimeError("refusing to reuse an existing disposable PostgreSQL data directory: " + str(expected_data))
    elif expected_data != default_data:
        raise RuntimeError("refusing an unexpected PostgreSQL data directory: " + str(expected_data))
    if not psql.exists() or not pg_ctl.exists() or not initdb.exists() or not pg_isready.exists():
        raise RuntimeError("local qa-tools/pg17 binaries or checked data directory are missing")

    if create_new and not reuse_initialized:
        expected_data.parent.mkdir(parents=True, exist_ok=True)
        print(f"LOCAL_QA_PG_INITDB: data_directory={expected_data}", flush=True)
        init_log_path = expected_data.with_name(expected_data.name + ".initdb.log")
        with init_log_path.open("w", encoding="utf-8") as init_log:
            try:
                initialized = subprocess.run(
                    [str(initdb), "-D", str(expected_data), "-U", "postgres", "--no-locale", "-E", "UTF8", "-A", "trust"],
                    text=True,
                    encoding="utf-8",
                    stdout=init_log,
                    stderr=subprocess.STDOUT,
                    env=env,
                    timeout=60,
                )
            except subprocess.TimeoutExpired as exc:
                init_log.flush()
                output_tail = init_log_path.read_text(encoding="utf-8", errors="replace")[-4000:]
                raise RuntimeError(
                    f"initdb timed out after 60 seconds; log={init_log_path}; output tail:\n{output_tail}"
                ) from exc
        if initialized.returncode:
            output_tail = init_log_path.read_text(encoding="utf-8", errors="replace")[-4000:]
            raise RuntimeError(
                f"could not initialize the new disposable cluster; log={init_log_path}; output tail:\n{output_tail}"
            )
    if not expected_data.is_dir():
        raise RuntimeError("PostgreSQL data directory is missing: " + str(expected_data))

    before = subprocess.run(
        [str(pg_ctl), "status", "-D", str(expected_data)],
        text=True,
        encoding="utf-8",
        capture_output=True,
        env=env,
        timeout=10,
    )
    if before.returncode == 0:
        raise RuntimeError("the selected PostgreSQL data directory already has a running postmaster; will not start or stop it")
    if "no server running" not in (before.stdout + before.stderr).lower():
        raise RuntimeError("could not establish that the selected data directory is stopped: " + before.stderr)
    if reuse_initialized:
        print(
            f"LOCAL_QA_PG_REUSE_VERIFIED: data_directory={expected_data} "
            f"PG_VERSION=17 postmaster_pid_absent pg_ctl_status=no_server_running",
            flush=True,
        )

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    attempt = uuid.uuid4().hex[:10]
    log_path = runs_dir / f"{expected_data.name}.{attempt}.postgres.log"
    pgctl_log_path = runs_dir / f"{expected_data.name}.{attempt}.pgctl.log"
    if log_path.exists() or pgctl_log_path.exists():
        raise RuntimeError("refusing to overwrite existing PostgreSQL proof logs")
    started_pid = None
    started_by_script = False
    start_attempted = False
    data_directory_verified = False
    db_created = False
    try:
        start_attempted = True
        start_timed_out = False
        with pgctl_log_path.open("w", encoding="utf-8") as pgctl_log:
            try:
                start = subprocess.run(
                    [str(pg_ctl), "start", "-D", str(expected_data), "-o", f"-p {port} -h 127.0.0.1", "-l", str(log_path), "-w", "-t", "20"],
                    text=True,
                    encoding="utf-8",
                    stdout=pgctl_log,
                    stderr=subprocess.STDOUT,
                    env=env,
                    timeout=30,
                )
            except subprocess.TimeoutExpired:
                start = None
                start_timed_out = True

        status = subprocess.run(
            [str(pg_ctl), "status", "-D", str(expected_data)],
            text=True,
            encoding="utf-8",
            capture_output=True,
            env=env,
            timeout=10,
        )
        pid_match = re.search(r"PID:\s*(\d+)", status.stdout + status.stderr)
        if not status.returncode and pid_match:
            started_pid = pid_match.group(1)
            started_by_script = True
        pgctl_output = pgctl_log_path.read_text(encoding="utf-8", errors="replace")
        if start_timed_out:
            raise RuntimeError(
                "pg_ctl start exceeded 30 seconds; "
                f"status={status.returncode} output={status.stdout}{status.stderr}; "
                f"pg_ctl_log={pgctl_log_path}; server_log={log_path}; {pgctl_output}"
            )
        if start is None or start.returncode:
            raise RuntimeError(
                "could not start the checked local QA cluster: "
                f"status={status.returncode} output={status.stdout}{status.stderr}; "
                f"pg_ctl_log={pgctl_log_path}; server_log={log_path}; {pgctl_output}"
            )
        if status.returncode or not pid_match:
            raise RuntimeError(
                "started cluster PID could not be verified: "
                f"{status.stdout}{status.stderr}; pg_ctl_log={pgctl_log_path}; server_log={log_path}"
            )

        ready = subprocess.run(
            [str(pg_isready), "-h", "127.0.0.1", "-p", str(port), "-d", "postgres", "-U", "postgres", "-t", "5"],
            text=True,
            encoding="utf-8",
            capture_output=True,
            env=env,
            timeout=8,
        )
        print(
            f"LOCAL_QA_PG_ISREADY: exit={ready.returncode} "
            f"stdout={ready.stdout.strip()} stderr={ready.stderr.strip()}",
            flush=True,
        )
        if ready.returncode:
            raise RuntimeError("fresh PostgreSQL cluster is not TCP-ready; see " + str(log_path))

        data_dir = sql("show data_directory", "postgres")
        if Path(data_dir).resolve() != expected_data:
            raise RuntimeError("started server reported an unexpected data directory: " + data_dir)
        data_directory_verified = True
        print(
            f"LOCAL_QA_PG_READY: data_directory={data_dir} port={port} pid={started_pid} "
            f"pgctl_log={pgctl_log_path} server_log={log_path}",
            flush=True,
        )

        setup_roles()
        migration = (repo / "supabase" / "migrations" / "20261102170000_s040_atomic_promo_reservations_and_product_metadata.sql").read_text(encoding="utf-8-sig")
        sql("CREATE DATABASE " + db, "postgres")
        db_created = True
        sql(FIXTURE)
        sql(migration)
        uid = "00000000-0000-4000-8000-000000000401"
        product = "00000000-0000-4000-8000-000000000402"
        campaign = "00000000-0000-4000-8000-000000000403"
        sql(fixture_user(uid))
        sql(f"insert into products(id,metadata,faq,pillars) values ('{product}','{{\"owner_note\":\"before\",\"seo_title\":\"\"}}',null,null)")

        # Consent, minimal-mode, malformed timezone, and recipient quiet hours fail closed.
        def decision(event):
            return service_call(reservation_row_query([uid], event))

        sql(f"update profiles_private set notif_promos=false where id='{uid}'")
        assert decision("deny-opt-out") == f"{uid}|f|preference_disabled"
        sql(f"update profiles_private set notif_promos=null where id='{uid}'")
        assert decision("deny-null") == f"{uid}|f|preference_disabled"
        sql(f"update profiles_private set notif_promos=true,notif_minimal_mode=true where id='{uid}'")
        assert decision("deny-minimal") == f"{uid}|f|minimal_mode"
        sql(f"update profiles_private set notif_minimal_mode=false,notif_quiet_start='00:00',notif_quiet_end='23:59' where id='{uid}'")
        assert decision("deny-quiet") == f"{uid}|f|quiet_hours"
        sql(f"update profiles_private set notif_quiet_start='22:00',notif_quiet_end='07:00',reminder_timezone='Not/AZone' where id='{uid}'")
        assert decision("deny-timezone") == f"{uid}|f|invalid_timezone"
        sql(f"update profiles_private set notif_quiet_start=null,notif_quiet_end=null,reminder_timezone='Asia/Kuala_Lumpur' where id='{uid}'")
        missing = "00000000-0000-4000-8000-000000000499"
        assert service_call(
            reservation_row_query([missing], "missing-pref")
        ) == f"{missing}|f|preference_disabled"
        assert service_call(
            reservation_row_query([uid], "store-drop-opt-out", require_drops="true")
        ) == f"{uid}|f|preference_disabled"
        sql(f"update profiles_private set notif_drops=true where id='{uid}'")
        assert service_call(
            reservation_row_query([uid], "store-drop-opt-in", require_drops="true")
        ) == f"{uid}|t|reserved"

        # The campaign dispatcher and direct path normalize the same product event.
        sql("delete from promo_delivery_reservations")
        product_key = "store_launch:" + product
        sql(f"update profiles_private set notif_drops=false where id='{uid}'")
        assert service_call(
            reservation_row_query([uid], product_key, "store_launch_direct")
        ) == f"{uid}|f|preference_disabled"
        assert service_call(
            reservation_row_query([uid], product_key, "campaign_dispatch", "'" + campaign + "'::uuid")
        ) == f"{uid}|f|preference_disabled"
        sql(f"update profiles_private set notif_drops=true where id='{uid}'")
        assert service_call(
            reservation_row_query([uid], product_key, "store_launch_direct")
        ) == f"{uid}|t|reserved"
        assert service_call(
            reservation_row_query([uid], product_key, "campaign_dispatch", "'" + campaign + "'::uuid")
        ) == f"{uid}|f|duplicate"
        assert sql(f"select count(*) from promo_delivery_reservations where user_id='{uid}'") == "1"

        # Same user/event idempotency and two overlapping new events cannot exceed two in 24h.
        sql("delete from promo_delivery_reservations")
        service_call(reservation_row_query([uid], "seed-event"))
        concurrent = overlap(
            reservation_row_query([uid], "concurrent-a"),
            "SET ROLE service_role; SET request.jwt.claim.role='service_role'; " + reservation_row_query([uid], "concurrent-b"),
        )
        assert concurrent == f"{uid}|f|cap_reached", concurrent
        assert sql(f"select count(*) from promo_delivery_reservations where user_id='{uid}'") == "2"
        assert service_call(
            reservation_row_query([uid], "concurrent-a")
        ) == f"{uid}|f|duplicate"
        print("PASS promo: opt-out, null consent, store-launch drops consent by direct/campaign identity, minimal mode, quiet hours, invalid timezone, missing prefs, cross-path idempotency, concurrent cap")

        # Existing enqueue_notification promo calls share the same reservation ledger.
        sql("delete from promo_delivery_reservations; delete from notification_deliveries; delete from notifications")
        event = "store_launch:" + product
        sql(f"update profiles_private set notif_drops=false where id='{uid}'")
        denied_enqueue = service_call(
            f"select enqueue_notification('{uid}'::uuid,'promo'::public.notification_category,'store_launch'::text,'Launch'::text,'Body'::text,'/product/test'::text,'{event}'::text,5::smallint,null::uuid,'{{}}'::jsonb)->>'sent'"
        )
        assert denied_enqueue == "false", denied_enqueue
        assert sql(f"select count(*) from promo_delivery_reservations where user_id='{uid}'") == "0"
        sql(f"update profiles_private set notif_drops=true where id='{uid}'")
        enqueue = service_call(
            f"select enqueue_notification('{uid}'::uuid,'promo'::public.notification_category,'store_launch'::text,'Launch'::text,'Body'::text,'/product/test'::text,'{event}'::text,5::smallint,null::uuid,'{{}}'::jsonb)->>'sent'"
        )
        assert enqueue == "true", enqueue
        assert service_call(
            reservation_row_query([uid], event)
        ) == f"{uid}|f|duplicate"
        # No status update/delete exists: an uncertain outcome leaves this row counted.
        assert sql(f"select count(*) from promo_delivery_reservations where user_id='{uid}' and event_key='{event}'") == "1"
        print("PASS enqueue: store-launch requires drops consent, reserves once, and provider uncertainty does not release the reservation")

        # True overlapping UPDATEs prove SEO and launched_at merge the latest JSONB row.
        sql(f"update products set metadata='{{\"owner_note\":\"before\",\"seo_title\":\"\"}}'::jsonb where id='{product}'")
        seo_patch = f"SET ROLE service_role; SET request.jwt.claim.role='service_role'; select apply_product_seo_patch('{product}'::uuid,'{{\"seo_title\":\"Generated title\"}}'::jsonb,null,null)"
        seo_overlap = overlap(
            f"update products set metadata=metadata||'{{\"owner_concurrent\":\"seo\"}}'::jsonb where id='{product}'",
            seo_patch,
            first_as_service_role=False,
        )
        sql(f"do $$ begin if (select metadata->>'owner_concurrent' from products where id='{product}') <> 'seo' or (select metadata->>'seo_title' from products where id='{product}') <> 'Generated title' then raise exception 'SEO merge lost concurrent metadata'; end if; end $$")
        sql(f"update products set metadata='{{\"owner_note\":\"before\"}}'::jsonb where id='{product}'")
        claim_overlap = overlap(
            f"update products set metadata=metadata||'{{\"owner_launch_concurrent\":\"keep\"}}'::jsonb where id='{product}'",
            f"SET ROLE service_role; SET request.jwt.claim.role='service_role'; select claim_product_launch_announcement('{product}'::uuid)->>'claimed'",
            first_as_service_role=False,
        )
        assert claim_overlap == "true", claim_overlap
        sql(f"do $$ begin if (select metadata->>'owner_launch_concurrent' from products where id='{product}') <> 'keep' or (select metadata->>'launched_at' from products where id='{product}') is null then raise exception 'launch merge lost concurrent metadata'; end if; end $$")
        print("PASS product metadata: real competing PostgreSQL connections preserve owner edits during SEO merge and launch claim")

        denied = sql(
            f"SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; select claim_product_launch_announcement('{product}'::uuid)",
            expected="permission denied",
        )
        assert denied is not None
    finally:
        if db_created:
            sql("DROP DATABASE " + db, "postgres")
        if start_attempted:
            current = subprocess.run(
                [str(pg_ctl), "status", "-D", str(expected_data)],
                text=True,
                encoding="utf-8",
                capture_output=True,
                env=env,
                timeout=10,
            )
            current_pid = re.search(r"PID:\s*(\d+)", current.stdout + current.stderr)
            if current_pid and started_pid is None and create_new:
                # This directory did not exist before this invocation and was
                # verified stopped immediately before our start attempt.
                started_pid = current_pid.group(1)
                started_by_script = True
            if current_pid and started_pid is None:
                raise RuntimeError("postmaster is running but its PID was not recorded; refusing to stop an ambiguous process")
            if current_pid and current_pid.group(1) == started_pid and started_by_script:
                if not data_directory_verified and not create_new:
                    raise RuntimeError("refusing to stop a server whose data directory was not verified")
                stop = subprocess.run(
                    [str(pg_ctl), "stop", "-D", str(expected_data), "-m", "fast", "-w", "-t", "20"],
                    text=True,
                    encoding="utf-8",
                    capture_output=True,
                    env=env,
                    timeout=30,
                )
                if stop.returncode:
                    raise RuntimeError("could not stop the exact QA postmaster started by this script: " + stop.stderr)
            elif current.returncode == 0:
                raise RuntimeError("postmaster PID changed; refused to stop an instance not started by this script")


if __name__ == "__main__":
    main()
