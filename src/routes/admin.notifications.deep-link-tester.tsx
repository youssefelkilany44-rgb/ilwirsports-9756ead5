import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { Input } from "@/components/ui/input";
import {
  ALL_DEEP_LINK_TYPES,
  type DeepLinkTargetType,
  resolveDeepLink,
  isInstalledStandalone,
} from "@/lib/deep-link";
import {
  listTargetRecords,
  sendDeepLinkTestPush,
  listTestEvents,
} from "@/lib/deep-link-test.functions";

export const Route = createFileRoute("/admin/notifications/deep-link-tester")({
  head: () => ({ meta: [{ title: "Deep Link Tester · ILWIR Admin" }] }),
  component: DeepLinkTester,
});

function DeepLinkTester() {
  const listTargetsFn = useServerFn(listTargetRecords);
  const sendFn = useServerFn(sendDeepLinkTestPush);
  const eventsFn = useServerFn(listTestEvents);

  const [type, setType] = useState<DeepLinkTargetType>("session");
  const [id, setId] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState<boolean | null>(null);

  useEffect(() => {
    setInstalled(isInstalledStandalone());
  }, []);

  // Load existing FCM token for current device
  useEffect(() => {
    (async () => {
      const __uid = getClientUserId();
      if (!__uid) return;
      const { data } = await supabase
        .from("fcm_tokens")
        .select("token,last_seen_at")
        .eq("user_id", __uid)
        .order("last_seen_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) setToken((data as unknown as { token: string }).token);
    })();
  }, []);

  const { data: targets } = useQuery({
    queryKey: ["dl-targets", type],
    queryFn: () => listTargetsFn({ data: { type } }),
  });

  const {
    data: events,
    refetch: refetchEvents,
    isError: eventsError,
    isPending: eventsLoading,
  } = useQuery({
    queryKey: ["dl-events"],
    queryFn: () => eventsFn({ data: { limit: 30 } }),
    refetchInterval: 10_000,
  });

  const resolved = (() => {
    try {
      return resolveDeepLink({ type, id: id || undefined }).path;
    } catch (e) {
      return `Error: ${(e as Error).message}`;
    }
  })();

  async function send() {
    if (!token) return toast.error("No FCM token registered on this device");
    setBusy(true);
    try {
      const r = await sendFn({
        data: {
          target: { type, id: id || null },
          token,
          title: `Test · ${type}`,
          body: `Tap to open ${resolved}`,
        },
      });
      if (r.ok) toast.success(`Provider accepted → ${r.resolvedRoute}. Device receipt pending.`);
      else toast.error(r.error || "Send failed");
      refetchEvents();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <header className="flex items-center gap-3">
        <Link
          to={"/admin/notifications" as never}
          className="text-muted-foreground hover:text-muted-foreground"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="font-display text-2xl font-black text-foreground">
            Deep-Link Testing Center
          </h1>
          <p className="text-sm text-foreground/60">
            Device:{" "}
            <span className="font-mono text-emerald-300">
              {installed === null ? "…" : installed ? "installed PWA / native" : "browser"}
            </span>
          </p>
        </div>
      </header>

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-card p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">Target</p>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as DeepLinkTargetType);
                setId("");
              }}
              className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground"
            >
              {ALL_DEEP_LINK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">
              ID / slug
            </p>
            {targets && targets.length > 0 ? (
              <select
                value={id}
                onChange={(e) => setId(e.target.value)}
                className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground"
              >
                <option value="">— pick one —</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                placeholder="id / slug (if applicable)"
                value={id}
                onChange={(e) => setId(e.target.value)}
              />
            )}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Resolves to: <code className="text-emerald-300">{resolved}</code>
        </p>

        <textarea
          placeholder="FCM token (auto-filled from this device)"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 font-mono text-[11px] text-foreground"
        />

        <button
          onClick={send}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send test push to my device
        </button>
      </section>

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-6">
        <h2 className="font-display text-lg font-bold text-foreground">Recent test events</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Provider acceptance records submission. Signed device receipts record observed receipt,
          display or interaction; legacy logs are unverified.
        </p>
        {eventsError && (
          <p role="alert" className="mt-3 text-sm text-rose-300">
            Test evidence could not be loaded.{" "}
            <button className="underline" onClick={() => void refetchEvents()}>
              Try again
            </button>
          </p>
        )}
        <div className="mt-3 overflow-x-auto rounded-xl border border-emerald-500/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-emerald-500/5 text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Route</th>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">Evidence</th>
                <th className="px-3 py-2">Installed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-500/10 text-foreground/80">
              {(events?.rows ?? []).map((row) => {
                const r = row;
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-1.5">
                      {new Date(r.created_at).toLocaleString("en-MY", {
                        timeZone: "Asia/Kuala_Lumpur",
                      })}
                    </td>
                    <td className="px-3 py-1.5">
                      {r.target_type ?? "—"}
                      {r.target_id ? ` · ${r.target_id}` : ""}
                    </td>
                    <td className="px-3 py-1.5 font-mono">{r.resolved_route ?? "—"}</td>
                    <td className="px-3 py-1.5">
                      {r.event.replaceAll("_", " ")}
                      {r.error ? ` · ${r.error}` : ""}
                    </td>
                    <td className="px-3 py-1.5">{r.evidence.replaceAll("_", " ")}</td>
                    <td className="px-3 py-1.5">
                      {r.installed === null ? "—" : r.installed ? "yes" : "no"}
                    </td>
                  </tr>
                );
              })}
              {!eventsError && (!events || events.rows.length === 0) && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">
                    {eventsLoading
                      ? "Loading test evidence…"
                      : "No test events yet. Send a test push to your registered device."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {events && !events.complete && (
          <p className="mt-2 text-xs text-muted-foreground">
            Showing {events.rows.length} most recent records of {events.total}.
          </p>
        )}
      </section>
    </div>
  );
}
