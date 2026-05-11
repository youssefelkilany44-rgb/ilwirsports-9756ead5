import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle2, XCircle, Loader2, Play, LogOut } from "lucide-react";

export const Route = createFileRoute("/admin/permissions-test")({
  head: () => ({ meta: [{ title: "Permissions Self-Test · ILWIR" }] }),
  component: PermissionsTestPage,
});

type StepResult = {
  label: string;
  status: "pending" | "running" | "ok" | "fail";
  detail?: string;
};

function PermissionsTestPage() {
  const [user, setUser] = useState<any>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [steps, setSteps] = useState<StepResult[]>([]);
  const [running, setRunning] = useState(false);

  async function loadUser() {
    const { data } = await supabase.auth.getUser();
    setUser(data.user ?? null);
    if (data.user) {
      const { data: r } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id);
      setRoles((r ?? []).map((x: any) => x.role));
    } else {
      setRoles([]);
    }
  }

  useEffect(() => {
    loadUser();
  }, []);

  async function runChecks() {
    setRunning(true);
    const s: StepResult[] = [];
    const push = (x: StepResult) => {
      s.push(x);
      setSteps([...s]);
    };

    // 1. session
    push({ label: "Authenticated session present", status: "running" });
    const { data: sess } = await supabase.auth.getSession();
    s[s.length - 1] = sess.session
      ? { label: "Authenticated session present", status: "ok", detail: sess.session.user.email ?? "" }
      : { label: "Authenticated session present", status: "fail", detail: "Not signed in" };
    setSteps([...s]);
    if (!sess.session) {
      setRunning(false);
      return;
    }
    const uid = sess.session.user.id;

    // 2. has_role admin
    push({ label: "has_role(uid, 'admin') RPC", status: "running" });
    {
      const { data, error } = await supabase.rpc("has_role", {
        _user_id: uid,
        _role: "admin",
      });
      s[s.length - 1] = error
        ? { label: "has_role(uid, 'admin') RPC", status: "fail", detail: error.message }
        : { label: "has_role(uid, 'admin') RPC", status: "ok", detail: `Result: ${data}` };
      setSteps([...s]);
    }

    // 3. is_staff
    push({ label: "is_staff(uid) RPC", status: "running" });
    {
      const { data, error } = await supabase.rpc("is_staff", { _uid: uid });
      s[s.length - 1] = error
        ? { label: "is_staff(uid) RPC", status: "fail", detail: error.message }
        : { label: "is_staff(uid) RPC", status: "ok", detail: `Result: ${data}` };
      setSteps([...s]);
    }

    // 4. is_suspended
    push({ label: "is_suspended(uid) RPC", status: "running" });
    {
      const { data, error } = await supabase.rpc("is_suspended", { _uid: uid });
      s[s.length - 1] = error
        ? { label: "is_suspended(uid) RPC", status: "fail", detail: error.message }
        : { label: "is_suspended(uid) RPC", status: "ok", detail: `Result: ${data}` };
      setSteps([...s]);
    }

    // 5. read own profile
    push({ label: "RLS: read own profile", status: "running" });
    {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,display_name,username")
        .eq("id", uid)
        .maybeSingle();
      s[s.length - 1] = error
        ? { label: "RLS: read own profile", status: "fail", detail: error.message }
        : {
            label: "RLS: read own profile",
            status: data ? "ok" : "fail",
            detail: data ? data.display_name ?? data.username ?? data.id : "No row",
          };
      setSteps([...s]);
    }

    // 6. update own profile (no-op timestamp)
    push({ label: "RLS: update own profile", status: "running" });
    {
      const { error } = await supabase
        .from("profiles")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", uid);
      s[s.length - 1] = error
        ? { label: "RLS: update own profile", status: "fail", detail: error.message }
        : { label: "RLS: update own profile", status: "ok", detail: "Update succeeded" };
      setSteps([...s]);
    }

    // 7. read analytics (admin-only)
    push({ label: "RLS: admin read analytics_events", status: "running" });
    {
      const { count, error } = await supabase
        .from("analytics_events")
        .select("*", { count: "exact", head: true });
      s[s.length - 1] = error
        ? {
            label: "RLS: admin read analytics_events",
            status: "fail",
            detail: error.message,
          }
        : {
            label: "RLS: admin read analytics_events",
            status: "ok",
            detail: `${count} rows visible`,
          };
      setSteps([...s]);
    }

    // 8. read sponsors (public)
    push({ label: "RLS: read sponsors (public)", status: "running" });
    {
      const { count, error } = await supabase
        .from("sponsors")
        .select("*", { count: "exact", head: true });
      s[s.length - 1] = error
        ? { label: "RLS: read sponsors (public)", status: "fail", detail: error.message }
        : {
            label: "RLS: read sponsors (public)",
            status: "ok",
            detail: `${count} rows visible`,
          };
      setSteps([...s]);
    }

    // 9. admin write sponsors (insert + cleanup)
    push({ label: "RLS: admin write sponsors (insert/delete)", status: "running" });
    {
      const probeName = `__permtest_${Date.now()}`;
      const { data: ins, error: ie } = await supabase
        .from("sponsors")
        .insert({ name: probeName, active: false, homepage_visible: false })
        .select("id")
        .maybeSingle();
      if (ie) {
        s[s.length - 1] = {
          label: "RLS: admin write sponsors (insert/delete)",
          status: "fail",
          detail: ie.message,
        };
      } else {
        const { error: de } = await supabase.from("sponsors").delete().eq("id", ins!.id);
        s[s.length - 1] = de
          ? {
              label: "RLS: admin write sponsors (insert/delete)",
              status: "fail",
              detail: `Insert ok, delete failed: ${de.message}`,
            }
          : {
              label: "RLS: admin write sponsors (insert/delete)",
              status: "ok",
              detail: "Insert + cleanup succeeded",
            };
      }
      setSteps([...s]);
    }

    // 10. cannot read others' notifications
    push({ label: "RLS: cannot read others' notifications", status: "running" });
    {
      const { data, error } = await supabase
        .from("notifications")
        .select("id,user_id")
        .neq("user_id", uid)
        .limit(1);
      s[s.length - 1] = error
        ? {
            label: "RLS: cannot read others' notifications",
            status: "ok",
            detail: `Blocked: ${error.message}`,
          }
        : {
            label: "RLS: cannot read others' notifications",
            status: (data ?? []).length === 0 ? "ok" : "fail",
            detail:
              (data ?? []).length === 0
                ? "Correctly returned 0 rows"
                : `Leaked ${data!.length} row(s)`,
          };
      setSteps([...s]);
    }

    setRunning(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  const isAdmin = roles.includes("admin") || roles.includes("super_admin");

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
            Sign in as a user or admin and run the suite. Each step exercises a
            specific role check or RLS rule.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={signOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/10"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out & switch account
          </button>
          <button
            onClick={runChecks}
            disabled={running || !user}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run checks
          </button>
        </div>
      </header>

      <section className="rounded-xl border border-emerald-900/40 bg-black/30 p-4">
        <div className="text-xs uppercase tracking-[0.18em] text-emerald-200/60">
          Current account
        </div>
        {user ? (
          <div className="mt-2 grid gap-1 text-sm text-emerald-100">
            <div>
              <span className="text-emerald-200/60">Email:</span> {user.email}
            </div>
            <div>
              <span className="text-emerald-200/60">UID:</span>{" "}
              <span className="font-mono text-xs">{user.id}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-emerald-200/60">Roles:</span>
              {roles.length === 0 && (
                <span className="text-emerald-200/40">none</span>
              )}
              {roles.map((r) => (
                <span
                  key={r}
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    r === "admin" || r === "super_admin"
                      ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30"
                      : "bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-400/20"
                  }`}
                >
                  {r}
                </span>
              ))}
              <span className="ml-2 text-xs text-emerald-200/50">
                ({isAdmin ? "Admin context" : "User context"})
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-rose-200">
            No active session. Sign in first.
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/60">
          Results
        </h2>
        <div className="space-y-2">
          {steps.length === 0 && (
            <p className="rounded-xl border border-dashed border-emerald-900/40 p-6 text-center text-sm text-emerald-200/40">
              Click <strong className="text-emerald-100">Run checks</strong> to start.
            </p>
          )}
          {steps.map((s, i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-xl border border-emerald-900/40 bg-black/30 p-3"
            >
              <div className="mt-0.5">
                {s.status === "ok" && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
                {s.status === "fail" && (
                  <XCircle className="h-4 w-4 text-rose-400" />
                )}
                {s.status === "running" && (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
                )}
                {s.status === "pending" && (
                  <div className="h-4 w-4 rounded-full border border-emerald-900/60" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm text-emerald-50">{s.label}</div>
                {s.detail && (
                  <div className="mt-0.5 break-words text-xs text-emerald-200/60">
                    {s.detail}
                  </div>
                )}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-emerald-200/40">
                {s.status}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
