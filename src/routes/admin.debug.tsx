import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { getStaffRole } from "@/lib/admin.functions";
import { getAdminDebugSnapshot } from "@/lib/admin/login-audit.functions";
import { Bug, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/debug")({
  head: () => ({
    meta: [{ title: "Admin Debug · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AdminDebugPage,
});

function AdminDebugPage() {
  const snapFn = useServerFn(getAdminDebugSnapshot);
  const staffFn = useServerFn(getStaffRole);
  const [clientSession, setClientSession] = useState<any>(null);

  useEffect(() => {
    setClientSession(authBoot.getState().user ? { user: authBoot.getState().user } : null);
  }, []);

  const snap = useQuery({
    queryKey: ["admin-debug-snapshot"],
    queryFn: () => snapFn(),
    staleTime: 0,
  });
  const staff = useQuery({
    queryKey: ["admin-debug-getStaffRole"],
    queryFn: () => staffFn(),
    staleTime: 0,
  });

  return (
    <div className="p-5 md:p-8 space-y-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Diagnostics
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-emerald-50">
            <Bug className="h-5 w-5" /> Admin debug
          </h1>
          <p className="mt-1 text-sm text-emerald-200/50">
            Live view of <code>getStaffRole</code> and session flags used by the /admin guard.
          </p>
        </div>
        <button
          onClick={() => {
            snap.refetch();
            staff.refetch();
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/40 bg-black/40 px-3 py-1.5 text-xs text-emerald-100 hover:border-emerald-400/40"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${snap.isFetching || staff.isFetching ? "animate-spin" : ""}`}
          />{" "}
          Refresh
        </button>
      </div>

      <Section title="getStaffRole() result">
        <Json value={staff.data ?? staff.error?.message ?? "loading…"} />
      </Section>

      <Section title="Server snapshot (server-validated)">
        <Json value={snap.data ?? snap.error?.message ?? "loading…"} />
      </Section>

      <Section title="Client session (browser only)">
        <Json
          value={
            clientSession
              ? {
                  user_id: clientSession.user?.id,
                  email: clientSession.user?.email,
                  provider: clientSession.user?.app_metadata?.provider,
                  expires_at: clientSession.expires_at,
                  token_type: clientSession.token_type,
                  has_access_token: Boolean(clientSession.access_token),
                  has_refresh_token: Boolean(clientSession.refresh_token),
                }
              : "no session"
          }
        />
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-emerald-900/40 bg-black/40 p-4">
      <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-300/60">{title}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Json({ value }: { value: unknown }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-black/60 p-3 text-[11px] leading-relaxed text-emerald-100/80">
      {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
    </pre>
  );
}
