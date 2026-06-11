import { createFileRoute } from "@tanstack/react-router";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, Loader2, Send, Calendar, AlertTriangle, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getFcmStatus } from "@/lib/fcm.functions";

export const Route = createFileRoute("/admin/notifications")({
  head: () => ({ meta: [{ title: "Push Notifications · ILWIR Admin" }] }),
  component: NotificationsPage,
});

function FcmStatusBanner() {
  const fetchStatus = useServerFn(getFcmStatus);
  const { data } = useQuery({ queryKey: ["fcm-status"], queryFn: () => fetchStatus() });
  if (!data) return null;
  const missing = Object.entries(data).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 text-sm text-emerald-100">
        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
        Firebase Cloud Messaging is fully configured. Queued campaigns dispatch within ~1 min.
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/5 p-4 text-sm text-amber-100">
      <AlertTriangle className="h-4 w-4 mt-0.5 text-amber-300" />
      <div>
        <p className="font-semibold">Firebase configuration incomplete — campaigns will queue but not dispatch.</p>
        <p className="mt-1 text-xs text-amber-200/80">Missing: {missing.join(", ")}</p>
      </div>
    </div>
  );
}


type Campaign = {
  id: string;
  title: string;
  body: string;
  url: string | null;
  status: string;
  audience: { type?: string };
  scheduled_at: string | null;
  sent_at: string | null;
  sent_count: number;
  delivered_count: number;
  opened_count: number;
  clicked_count: number;
  created_at: string;
};

function NotificationsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [subCount, setSubCount] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [audienceType, setAudienceType] = useState<"all" | "admins" | "members">("all");
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [c, s] = await Promise.all([
      supabase
        .from("push_campaigns")
        .select(
          "id,title,body,url,status,audience,scheduled_at,sent_at,sent_count,delivered_count,opened_count,clicked_count,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("push_subscriptions").select("id", { count: "exact", head: true }),
    ]);
    if (c.error) toast.error(c.error.message);
    setCampaigns((c.data as Campaign[]) ?? []);
    setSubCount(s.count ?? 0);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (sendNow: boolean) => {
    if (!title.trim() || !body.trim()) {
      toast.error("Title and body are required");
      return;
    }
    setBusy(true);
    const payload = {
      title: title.trim(),
      body: body.trim(),
      url: url.trim() || null,
      audience: { type: audienceType },
      scheduled_at: sendNow ? null : scheduledAt || null,
      status: sendNow ? "queued" : scheduledAt ? "scheduled" : "draft",
    };
    const { error } = await supabase.from("push_campaigns").insert(payload);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(sendNow ? "Notification queued" : "Saved");
    setTitle("");
    setBody("");
    setUrl("");
    setScheduledAt("");
    load();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6 pb-24">
      <AdminTabGuide
        title="Push notifications"
        storageKey="notifications"
        summary="Send transactional and broadcast push notifications via FCM. Use the Campaign Center for scheduled or segmented sends, and Delivery Monitoring to debug undelivered messages."
        bullets={[
          "Test on a single device before broadcasting platform-wide.",
          "Deep links require the Deep-Link Tester to validate routing.",
        ]}
      />
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-rose-500/15 text-rose-200 ring-1 ring-rose-400/30">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-black text-emerald-50">
              Push Notifications
            </h1>
            <p className="text-sm text-emerald-100/60">
              {subCount === null
                ? "Loading subscribers…"
                : `${subCount.toLocaleString()} subscribed device${subCount === 1 ? "" : "s"}`}
            </p>
          </div>
        </div>
      </header>

      <FcmStatusBanner />


      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-6">
        <h2 className="font-display text-lg font-bold text-emerald-50">Compose</h2>
        <Input
          placeholder="Notification title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
        />
        <textarea
          placeholder="Notification body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={240}
          rows={3}
          className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30 focus:border-emerald-400/40 focus:outline-none"
        />
        <Input
          placeholder="Click-through URL (optional)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-emerald-200/60">Audience</p>
            <select
              value={audienceType}
              onChange={(e) => setAudienceType(e.target.value as any)}
              className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50"
            >
              <option value="all">All subscribers</option>
              <option value="members">Members only</option>
              <option value="admins">Admins only</option>
            </select>
          </div>
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-emerald-200/60">
              Schedule (optional)
            </p>
            <Input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={() => save(true)}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Queue now
          </button>
          <button
            onClick={() => save(false)}
            disabled={busy || !scheduledAt}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-5 py-2.5 text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/10 disabled:opacity-60"
          >
            <Calendar className="h-4 w-4" />
            Schedule
          </button>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-display text-lg font-bold text-emerald-50">Campaigns</h2>
        <div className="overflow-hidden rounded-2xl border border-emerald-500/15">
          <table className="w-full text-left text-sm">
            <thead className="bg-emerald-500/5 text-xs uppercase tracking-wider text-emerald-200/60">
              <tr>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Audience</th>
                <th className="px-4 py-2">Sent</th>
                <th className="px-4 py-2">Opened</th>
                <th className="px-4 py-2">Clicked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-500/10 text-emerald-100/80">
              {campaigns?.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2 font-medium">{c.title}</td>
                  <td className="px-4 py-2 text-emerald-200/70">{c.status}</td>
                  <td className="px-4 py-2 text-emerald-200/70">
                    {c.audience?.type ?? "all"}
                  </td>
                  <td className="px-4 py-2">{c.sent_count}</td>
                  <td className="px-4 py-2">{c.opened_count}</td>
                  <td className="px-4 py-2">{c.clicked_count}</td>
                </tr>
              ))}
              {campaigns && campaigns.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-emerald-200/40">
                    No campaigns yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
