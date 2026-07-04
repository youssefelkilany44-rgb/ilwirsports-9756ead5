import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";

export const Route = createFileRoute("/admin/permissions-test")({
  head: () => ({ meta: [{ title: "Permissions Self-Test · ILWIR" }] }),
  component: PermissionsTestPage,
});

type Status = "pending" | "running" | "ok" | "fail";
type StepKey =
  | "session"
  | "has_role_admin"
  | "is_staff"
  | "is_suspended"
  | "read_own_profile"
  | "update_own_profile"
  | "read_analytics"
  | "read_sponsors"
  | "write_sponsors"
  | "no_others_notifs";

type StepResult = { key: StepKey; label: string; status: Status; detail?: string };
type Slot = "A" | "B";
type Identity = { email: string; uid: string; roles: string[] } | null;

const STEPS: { key: StepKey; label: string }[] = [
  { key: "session", label: "Authenticated session present" },
  { key: "has_role_admin", label: "has_role(uid, 'admin') RPC" },
  { key: "is_staff", label: "is_staff(uid) RPC" },
  { key: "is_suspended", label: "is_suspended(uid) RPC" },
  { key: "read_own_profile", label: "RLS: read own profile" },
  { key: "update_own_profile", label: "RLS: update own profile" },
  { key: "read_analytics", label: "RLS: admin read analytics_events" },
  { key: "read_sponsors", label: "RLS: read sponsors (public)" },
  { key: "write_sponsors", label: "RLS: admin write sponsors (insert/delete)" },
  { key: "no_others_notifs", label: "RLS: cannot read others' notifications" },
];

const HISTORY_KEY = "ilwir.permtest.history.v1";
const MAX_HISTORY = 5;

type HistoryEntry = {
  ts: number;
  A?: { id: Identity; results: StepResult[] };
  B?: { id: Identity; results: StepResult[] };
};

function loadHistory(): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function saveHistory(h: HistoryEntry[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, MAX_HISTORY)));
}

function makeSecondaryClient(): SupabaseClient {
  const url =
    (import.meta as any).env.VITE_SUPABASE_URL ?? (process as any).env?.SUPABASE_URL;
  const key =
    (import.meta as any).env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    (process as any).env?.SUPABASE_PUBLISHABLE_KEY;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined as any },
  });
}

async function runStep(
  key: StepKey,
  client: SupabaseClient,
  uid: string,
): Promise<StepResult> {
  const label = STEPS.find((s) => s.key === key)!.label;
  try {
    switch (key) {
      case "session": {
        const { data } = await client.auth.getUser();
        return data.user
          ? { key, label, status: "ok", detail: data.user.email ?? "" }
          : { key, label, status: "fail", detail: "Not signed in" };
      }
      case "has_role_admin": {
        const { data, error } = await client.rpc("has_role" as any, {
          _user_id: uid,
          _role: "admin",
        });
        if (error) return { key, label, status: "fail", detail: error.message };
        return { key, label, status: "ok", detail: `Result: ${data}` };
      }
      case "is_staff": {
        const { data, error } = await client.rpc("is_staff" as any, { _uid: uid });
        if (error) return { key, label, status: "fail", detail: error.message };
        return { key, label, status: "ok", detail: `Result: ${data}` };
      }
      case "is_suspended": {
        const { data, error } = await client.rpc("is_suspended" as any, { _uid: uid });
        if (error) return { key, label, status: "fail", detail: error.message };
        return { key, label, status: "ok", detail: `Result: ${data}` };
      }
      case "read_own_profile": {
        const { data, error } = await client
          .from("profiles")
          .select("id,display_name,username")
          .eq("id", uid)
          .maybeSingle();
        if (error) return { key, label, status: "fail", detail: error.message };
        return data
          ? {
              key,
              label,
              status: "ok",
              detail: data.display_name ?? data.username ?? data.id,
            }
          : { key, label, status: "fail", detail: "No row" };
      }
      case "update_own_profile": {
        const { error } = await client
          .from("profiles")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", uid);
        return error
          ? { key, label, status: "fail", detail: error.message }
          : { key, label, status: "ok", detail: "Update succeeded" };
      }
      case "read_analytics": {
        const { count, error } = await client
          .from("analytics_events")
          .select("*", { count: "exact", head: true });
        return error
          ? { key, label, status: "fail", detail: error.message }
          : { key, label, status: "ok", detail: `${count} rows visible` };
      }
      case "read_sponsors": {
        const { count, error } = await client
          .from("sponsors")
          .select("*", { count: "exact", head: true });
        return error
          ? { key, label, status: "fail", detail: error.message }
          : { key, label, status: "ok", detail: `${count} rows visible` };
      }
      case "write_sponsors": {
        const probe = `__permtest_${Date.now()}`;
        const { data: ins, error: ie } = await client
          .from("sponsors")
          .insert({ name: probe, active: false, homepage_visible: false })
          .select("id")
          .maybeSingle();
        if (ie) return { key, label, status: "fail", detail: ie.message };
        const { error: de } = await client.from("sponsors").delete().eq("id", ins!.id);
        return de
          ? { key, label, status: "fail", detail: `Insert ok, delete failed: ${de.message}` }
          : { key, label, status: "ok", detail: "Insert + cleanup succeeded" };
      }
      case "no_others_notifs": {
        const { data, error } = await client
          .from("notifications")
          .select("id,user_id")
          .neq("user_id", uid)
          .limit(1);
        if (error) {
          const raw = error.message ?? "";
          const isRls = /permission denied/i.test(raw) || /row-level security/i.test(raw);
          return isRls
            ? { key, label, status: "ok", detail: `Blocked: ${raw}` }
            : { key, label, status: "fail", detail: raw };
        }
        return (data ?? []).length === 0
          ? { key, label, status: "ok", detail: "Correctly returned 0 rows" }
          : { key, label, status: "fail", detail: `Leaked ${(data ?? []).length} row(s)` };
      }
    }
  } catch (e: any) {
    return { key, label, status: "fail", detail: e?.message ?? String(e) };
  }
}

function PermissionsTestPage() {
  // Slot A = primary (uses shared `supabase` client / current admin session)
  // Slot B = secondary (in-page sign-in via isolated client, no persistence)
  const [identityA, setIdentityA] = useState<Identity>(null);
  const [identityB, setIdentityB] = useState<Identity>(null);
  const [resultsA, setResultsA] = useState<Record<StepKey, StepResult | undefined>>({} as any);
  const [resultsB, setResultsB] = useState<Record<StepKey, StepResult | undefined>>({} as any);
  const [runningA, setRunningA] = useState<Set<StepKey>>(new Set());
  const [runningB, setRunningB] = useState<Set<StepKey>>(new Set());
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Secondary client + form state
  const [secondary] = useState<SupabaseClient>(() => makeSecondaryClient());
  const [showLoginB, setShowLoginB] = useState(false);
  const [emailB, setEmailB] = useState("");
  const [passwordB, setPasswordB] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    setHistory(loadHistory());
    refreshIdentity("A");
  }, []);

  async function refreshIdentity(slot: Slot) {
    const client = slot === "A" ? supabase : secondary;
    const { data } = await client.auth.getUser();
    if (!data.user) {
      slot === "A" ? setIdentityA(null) : setIdentityB(null);
      return;
    }
    const { data: r } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id);
    const id: Identity = {
      email: data.user.email ?? "",
      uid: data.user.id,
      roles: (r ?? []).map((x: any) => x.role),
    };
    slot === "A" ? setIdentityA(id) : setIdentityB(id);
  }

  async function loginB(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginErr(null);
    const { error } = await secondary.auth.signInWithPassword({
      email: emailB,
      password: passwordB,
    });
    setLoggingIn(false);
    if (error) {
      setLoginErr(error.message);
      return;
    }
    setShowLoginB(false);
    setPasswordB("");
    await refreshIdentity("B");
  }

  async function logoutB() {
    await secondary.auth.signOut();
    setIdentityB(null);
    setResultsB({} as any);
  }

  async function runOne(slot: Slot, key: StepKey) {
    const id = slot === "A" ? identityA : identityB;
    if (!id) return;
    const client = slot === "A" ? supabase : secondary;
    const setRun = slot === "A" ? setRunningA : setRunningB;
    const setRes = slot === "A" ? setResultsA : setResultsB;
    setRun((p) => new Set(p).add(key));
    const r = await runStep(key, client, id.uid);
    setRes((prev) => ({ ...prev, [key]: r }));
    setRun((p) => {
      const n = new Set(p);
      n.delete(key);
      return n;
    });
  }

  async function runAll(slot: Slot) {
    const id = slot === "A" ? identityA : identityB;
    if (!id) return;
    const setRes = slot === "A" ? setResultsA : setResultsB;
    setRes({} as any);
    for (const s of STEPS) {
      await runOne(slot, s.key);
    }
    persistAttempt();
  }

  async function runFailed(slot: Slot) {
    const res = slot === "A" ? resultsA : resultsB;
    const failed = STEPS.filter((s) => res[s.key]?.status === "fail");
    for (const s of failed) await runOne(slot, s.key);
    persistAttempt();
  }

  async function runBoth() {
    await Promise.all([runAll("A"), runAll("B")]);
  }

  function persistAttempt() {
    const entry: HistoryEntry = {
      ts: Date.now(),
      A: identityA
        ? { id: identityA, results: STEPS.map((s) => resultsA[s.key]).filter(Boolean) as StepResult[] }
        : undefined,
      B: identityB
        ? { id: identityB, results: STEPS.map((s) => resultsB[s.key]).filter(Boolean) as StepResult[] }
        : undefined,
    };
    if (!entry.A && !entry.B) return;
    const next = [entry, ...history].slice(0, MAX_HISTORY);
    setHistory(next);
    saveHistory(next);
  }

  function clearHistory() {
    setHistory([]);
    saveHistory([]);
  }

  // Re-persist whenever results settle (debounced via effect)
  useEffect(() => {
    if (!runningA.size && Object.keys(resultsA).length > 0) {
      persistAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningA.size]);
  useEffect(() => {
    if (!runningB.size && Object.keys(resultsB).length > 0) {
      persistAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningB.size]);

  return (
    <div className="p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Diagnostics
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-emerald-50">
            Permissions Self-Test
          </h1>
          <p className="mt-1 text-sm text-emerald-200/50">
            Run RLS and role checks under two accounts side-by-side without
            signing out of admin.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={runBoth}
            disabled={!identityA || !identityB}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" /> Run both
          </button>
          <button
            onClick={clearHistory}
            disabled={!history.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/10 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear history
          </button>
        </div>
      </header>

      <section className="grid gap-4 lg:grid-cols-2">
        <SlotPanel
          slot="A"
          title="Account A · Current session"
          identity={identityA}
          results={resultsA}
          running={runningA}
          onRunAll={() => runAll("A")}
          onRunFailed={() => runFailed("A")}
          onRunOne={(k) => runOne("A", k)}
          onSwap={() => refreshIdentity("A")}
        />
        <div>
          <SlotPanel
            slot="B"
            title="Account B · In-page session"
            identity={identityB}
            results={resultsB}
            running={runningB}
            onRunAll={() => runAll("B")}
            onRunFailed={() => runFailed("B")}
            onRunOne={(k) => runOne("B", k)}
            onSwap={() => refreshIdentity("B")}
            extraActions={
              identityB ? (
                <button
                  onClick={logoutB}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/10"
                >
                  <X className="h-3 w-3" /> Sign out B
                </button>
              ) : (
                <button
                  onClick={() => setShowLoginB((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-100 hover:bg-emerald-500/20"
                >
                  <UserPlus className="h-3 w-3" /> Sign in as second account
                </button>
              )
            }
          />
          {showLoginB && !identityB && (
            <form
              onSubmit={loginB}
              className="mt-2 rounded-xl border border-emerald-900/40 bg-black/30 p-3 space-y-2"
            >
              <p className="text-[11px] uppercase tracking-[0.18em] text-emerald-200/60">
                Sign in (isolated, won't disturb your admin session)
              </p>
              <input
                type="email"
                placeholder="Email"
                value={emailB}
                onChange={(e) => setEmailB(e.target.value)}
                required
                className="w-full rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1.5 text-sm text-emerald-100"
              />
              <input
                type="password"
                placeholder="Password"
                value={passwordB}
                onChange={(e) => setPasswordB(e.target.value)}
                required
                className="w-full rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1.5 text-sm text-emerald-100"
              />
              {loginErr && <p className="text-xs text-rose-300">{loginErr}</p>}
              <button
                type="submit"
                disabled={loggingIn}
                className="w-full rounded-md border border-emerald-400/30 bg-emerald-500/10 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-40"
              >
                {loggingIn ? "Signing in…" : "Sign in to slot B"}
              </button>
            </form>
          )}
        </div>
      </section>

      {(identityA || identityB) && (
        <section>
          <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
            Side-by-side comparison
          </h2>
          <ComparisonTable a={resultsA} b={resultsB} />
        </section>
      )}

      {history.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
            Previous attempts (last {history.length})
          </h2>
          <div className="space-y-2">
            {history.map((h, i) => (
              <HistoryRow key={h.ts} entry={h} index={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SlotPanel({
  slot,
  title,
  identity,
  results,
  running,
  onRunAll,
  onRunFailed,
  onRunOne,
  onSwap,
  extraActions,
}: {
  slot: Slot;
  title: string;
  identity: Identity;
  results: Record<StepKey, StepResult | undefined>;
  running: Set<StepKey>;
  onRunAll: () => void;
  onRunFailed: () => void;
  onRunOne: (k: StepKey) => void;
  onSwap: () => void;
  extraActions?: React.ReactNode;
}) {
  const failedCount = STEPS.filter((s) => results[s.key]?.status === "fail").length;
  const ranCount = STEPS.filter((s) => results[s.key]).length;
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-black/30 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.18em] text-emerald-200/60">
            Slot {slot}
          </div>
          <div className="font-display text-lg text-emerald-50">{title}</div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {extraActions}
          <button
            onClick={onSwap}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/50 bg-black/30 px-2 py-1 text-[11px] text-emerald-200/70 hover:bg-emerald-950/30"
            title="Refresh identity"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {identity ? (
        <div className="rounded-lg border border-emerald-900/40 bg-black/30 px-3 py-2 text-xs">
          <div className="text-emerald-100">{identity.email}</div>
          <div className="font-mono text-[10px] text-emerald-200/50">{identity.uid}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {identity.roles.length === 0 && (
              <span className="text-emerald-200/40">no roles</span>
            )}
            {identity.roles.map((r) => (
              <span
                key={r}
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  r === "admin"
                    ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30"
                    : "bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-400/20"
                }`}
              >
                {r}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-emerald-900/40 px-3 py-3 text-xs text-emerald-200/40">
          No active session.
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={onRunAll}
          disabled={!identity || running.size > 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-40"
        >
          <Play className="h-3 w-3" /> Run all
        </button>
        <button
          onClick={onRunFailed}
          disabled={!identity || running.size > 0 || failedCount === 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-500/20 disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" /> Rerun failed ({failedCount})
        </button>
        <span className="ml-auto text-[10px] uppercase tracking-widest text-emerald-200/40">
          {ranCount}/{STEPS.length}
        </span>
      </div>

      <div className="space-y-1.5">
        {STEPS.map((s) => {
          const r = results[s.key];
          const isRunning = running.has(s.key);
          return (
            <div
              key={s.key}
              className="flex items-start gap-2 rounded-lg border border-emerald-900/30 bg-black/20 px-2.5 py-2"
            >
              <div className="mt-0.5">
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
                ) : r?.status === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : r?.status === "fail" ? (
                  <XCircle className="h-4 w-4 text-rose-400" />
                ) : (
                  <div className="h-4 w-4 rounded-full border border-emerald-900/60" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-emerald-50">{s.label}</div>
                {r?.detail && (
                  <div className="mt-0.5 break-words text-[11px] text-emerald-200/60">
                    {r.detail}
                  </div>
                )}
              </div>
              <button
                onClick={() => onRunOne(s.key)}
                disabled={!identity || isRunning}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-900/50 bg-black/30 px-1.5 py-0.5 text-[10px] text-emerald-200/70 hover:bg-emerald-950/30 disabled:opacity-40"
                title="Retry this step"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function dot(s?: Status) {
  if (!s) return "—";
  if (s === "ok") return "✓";
  if (s === "fail") return "✗";
  return "…";
}

function ComparisonTable({
  a,
  b,
}: {
  a: Record<StepKey, StepResult | undefined>;
  b: Record<StepKey, StepResult | undefined>;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-emerald-900/40 bg-black/30">
      <table className="w-full text-xs">
        <thead className="bg-emerald-950/40 text-emerald-200/60">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Step</th>
            <th className="px-3 py-2 text-center font-medium w-16">A</th>
            <th className="px-3 py-2 text-center font-medium w-16">B</th>
            <th className="px-3 py-2 text-left font-medium">A detail</th>
            <th className="px-3 py-2 text-left font-medium">B detail</th>
            <th className="px-3 py-2 text-center font-medium w-24">Match</th>
          </tr>
        </thead>
        <tbody>
          {STEPS.map((s) => {
            const ra = a[s.key];
            const rb = b[s.key];
            const same = ra && rb && ra.status === rb.status;
            return (
              <tr key={s.key} className="border-t border-emerald-900/30">
                <td className="px-3 py-2 text-emerald-100">{s.label}</td>
                <td
                  className={`px-3 py-2 text-center ${ra?.status === "ok" ? "text-emerald-300" : ra?.status === "fail" ? "text-rose-300" : "text-emerald-200/40"}`}
                >
                  {dot(ra?.status)}
                </td>
                <td
                  className={`px-3 py-2 text-center ${rb?.status === "ok" ? "text-emerald-300" : rb?.status === "fail" ? "text-rose-300" : "text-emerald-200/40"}`}
                >
                  {dot(rb?.status)}
                </td>
                <td className="px-3 py-2 text-emerald-200/60">{ra?.detail ?? "—"}</td>
                <td className="px-3 py-2 text-emerald-200/60">{rb?.detail ?? "—"}</td>
                <td className="px-3 py-2 text-center">
                  {!ra || !rb ? (
                    <span className="text-emerald-200/30">—</span>
                  ) : same ? (
                    <span className="text-emerald-300">same</span>
                  ) : (
                    <span className="text-amber-300">differs</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function HistoryRow({ entry, index }: { entry: HistoryEntry; index: number }) {
  const summarize = (slot?: { id: Identity; results: StepResult[] }) => {
    if (!slot) return "—";
    const ok = slot.results.filter((r) => r.status === "ok").length;
    const fail = slot.results.filter((r) => r.status === "fail").length;
    return `${slot.id?.email ?? "?"} · ${ok} ok / ${fail} fail`;
  };
  return (
    <details className="rounded-lg border border-emerald-900/40 bg-black/30 px-3 py-2 text-xs">
      <summary className="cursor-pointer text-emerald-100">
        <span className="text-emerald-200/60">#{index + 1}</span>{" "}
        {new Date(entry.ts).toLocaleString()} ·{" "}
        <span className="text-emerald-200/70">A: {summarize(entry.A)}</span> ·{" "}
        <span className="text-emerald-200/70">B: {summarize(entry.B)}</span>
      </summary>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        {(["A", "B"] as Slot[]).map((slot) => {
          const s = slot === "A" ? entry.A : entry.B;
          if (!s) return <div key={slot} />;
          return (
            <div key={slot} className="rounded-md border border-emerald-900/30 p-2">
              <div className="mb-1 text-emerald-200/60">Slot {slot}</div>
              <ul className="space-y-0.5">
                {s.results.map((r) => (
                  <li key={r.key} className="flex items-start gap-2">
                    <span
                      className={
                        r.status === "ok"
                          ? "text-emerald-300"
                          : r.status === "fail"
                            ? "text-rose-300"
                            : "text-emerald-200/40"
                      }
                    >
                      {dot(r.status)}
                    </span>
                    <span className="flex-1 text-emerald-100/80">{r.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
}
