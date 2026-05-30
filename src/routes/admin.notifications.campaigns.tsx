import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Send, Calendar, AlertTriangle, CheckCircle2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { getFcmStatus } from "@/lib/fcm.functions";
import {
  previewAudienceCount,
  dispatchCampaignNow,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import { ALL_DEEP_LINK_TYPES, type DeepLinkTargetType, resolveDeepLink } from "@/lib/deep-link";

export const Route = createFileRoute("/admin/notifications/campaigns")({
  head: () => ({ meta: [{ title: "Campaign Center · ILWIR Admin" }] }),
  component: CampaignCenter,
});

type AudienceType = AudienceInput["type"];

const AUDIENCE_TYPES: { value: AudienceType; label: string }[] = [
  { value: "all", label: "All subscribers" },
  { value: "members", label: "All members" },
  { value: "admins", label: "Admins only" },
  { value: "topic", label: "FCM topic" },
  { value: "countries", label: "Countries" },
  { value: "cities", label: "Cities" },
  { value: "club", label: "Club members" },
  { value: "tournament_participants", label: "Tournament participants" },
  { value: "session", label: "Session participants" },
  { value: "tokens", label: "Specific user IDs" },
];

function FcmBanner() {
  const fetchStatus = useServerFn(getFcmStatus);
  const { data } = useQuery({ queryKey: ["fcm-status"], queryFn: () => fetchStatus() });
  if (!data) return null;
  const missing = Object.entries(data).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length === 0)
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 text-sm text-emerald-100">
        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
        Firebase Cloud Messaging is fully configured.
      </div>
    );
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/5 p-4 text-sm text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-300" />
      <div>
        <p className="font-semibold">
          Firebase configuration incomplete — campaigns will queue but cannot dispatch.
        </p>
        <p className="mt-1 text-xs text-amber-200/80">Missing: {missing.join(", ")}</p>
      </div>
    </div>
  );
}

function buildAudience(
  type: AudienceType,
  raw: {
    topic: string;
    countries: string;
    cities: string;
    clubId: string;
    tournamentId: string;
    sessionId: string;
    tokens: string;
  },
): AudienceInput | null {
  switch (type) {
    case "all":
    case "members":
    case "admins":
      return { type };
    case "topic":
      return raw.topic.trim() ? { type, topic: raw.topic.trim() } : null;
    case "countries": {
      const list = raw.countries.split(",").map((s) => s.trim()).filter(Boolean);
      return list.length ? { type, countries: list } : null;
    }
    case "cities": {
      const list = raw.cities.split(",").map((s) => s.trim()).filter(Boolean);
      return list.length ? { type, cities: list } : null;
    }
    case "club":
      return raw.clubId.trim() ? { type, club_id: raw.clubId.trim() } : null;
    case "tournament_participants":
      return raw.tournamentId.trim() ? { type, tournament_id: raw.tournamentId.trim() } : null;
    case "session":
      return raw.sessionId.trim() ? { type, session_id: raw.sessionId.trim() } : null;
    case "tokens": {
      const ids = raw.tokens
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return ids.length ? { type, user_ids: ids } : null;
    }
  }
}

function CampaignCenter() {
  const previewFn = useServerFn(previewAudienceCount);
  const dispatchFn = useServerFn(dispatchCampaignNow);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("general");
  const [scheduledAt, setScheduledAt] = useState("");
  const [audienceType, setAudienceType] = useState<AudienceType>("all");
  const [raw, setRaw] = useState({
    topic: "",
    countries: "",
    cities: "",
    clubId: "",
    tournamentId: "",
    sessionId: "",
    tokens: "",
  });
  const [deepLinkType, setDeepLinkType] = useState<DeepLinkTargetType>("notifications");
  const [deepLinkId, setDeepLinkId] = useState("");
  const [preview, setPreview] = useState<{ users: number | null; devices: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const resolvedUrl = (() => {
    try {
      return resolveDeepLink({ type: deepLinkType, id: deepLinkId || undefined }).path;
    } catch {
      return null;
    }
  })();

  async function runPreview() {
    const audience = buildAudience(audienceType, raw);
    if (!audience) return toast.error("Audience inputs are incomplete");
    try {
      const r = await previewFn({ data: { audience } });
      setPreview({ users: r.users, devices: r.devices });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function save(sendNow: boolean) {
    if (!title.trim() || !body.trim()) return toast.error("Title and body are required");
    if (!resolvedUrl) return toast.error("Deep link is invalid (missing id?)");
    const audience = buildAudience(audienceType, raw);
    if (!audience) return toast.error("Audience inputs are incomplete");
    setBusy(true);
    const insertPayload = {
      title: title.trim(),
      body: body.trim(),
      url: resolvedUrl,
      category,
      audience,
      deep_link_target: { type: deepLinkType, id: deepLinkId || null },
      scheduled_at: sendNow ? null : scheduledAt || null,
      status: sendNow ? "queued" : scheduledAt ? "scheduled" : "draft",
    };
    const { data: inserted, error } = await supabase
      .from("push_campaigns")
      .insert(insertPayload as never)
      .select("id")
      .single();
    if (error || !inserted) {
      setBusy(false);
      return toast.error(error?.message || "Insert failed");
    }
    if (sendNow) {
      try {
        await dispatchFn({ data: { id: (inserted as { id: string }).id } });
      } catch (e) {
        toast.error("Queued but dispatcher ping failed: " + (e as Error).message);
      }
    }
    setBusy(false);
    toast.success(sendNow ? "Campaign queued for delivery" : "Campaign saved");
    setTitle("");
    setBody("");
    setScheduledAt("");
    setDeepLinkId("");
    setPreview(null);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-emerald-50">Campaign Center</h1>
          <p className="text-sm text-emerald-100/60">
            Audience targeting · scheduling · deep-links · delivery tracking
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <Link
            to={"/admin/notifications/monitoring" as never}
            className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-emerald-200 hover:bg-emerald-500/10"
          >
            Monitoring
          </Link>
          <Link
            to={"/admin/notifications/deep-link-tester" as never}
            className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-emerald-200 hover:bg-emerald-500/10"
          >
            Deep-Link Tester
          </Link>
        </div>
      </header>

      <FcmBanner />

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-6">
        <h2 className="font-display text-lg font-bold text-emerald-50">Message</h2>
        <Input
          placeholder="Title (max 80 chars)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
        />
        <textarea
          placeholder="Body (max 240 chars)"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={240}
          rows={3}
          className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-emerald-200/60">
              Category
            </p>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50"
            >
              {["general", "sessions", "clubs", "tournaments", "messages", "mentions", "deen", "store"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ),
              )}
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
      </section>

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-6">
        <h2 className="font-display text-lg font-bold text-emerald-50">Deep link target</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={deepLinkType}
            onChange={(e) => setDeepLinkType(e.target.value as DeepLinkTargetType)}
            className="rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50"
          >
            {ALL_DEEP_LINK_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <Input
            placeholder="Target id / slug (where required)"
            value={deepLinkId}
            onChange={(e) => setDeepLinkId(e.target.value)}
          />
        </div>
        <p className="text-xs text-emerald-200/60">
          Resolved URL:{" "}
          <code className="text-emerald-300">{resolvedUrl ?? "— invalid —"}</code>
        </p>
      </section>

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-6">
        <h2 className="font-display text-lg font-bold text-emerald-50">Audience</h2>
        <select
          value={audienceType}
          onChange={(e) => {
            setAudienceType(e.target.value as AudienceType);
            setPreview(null);
          }}
          className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50 sm:max-w-xs"
        >
          {AUDIENCE_TYPES.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>

        {audienceType === "topic" && (
          <Input
            placeholder="topic name (e.g. tournaments_kl)"
            value={raw.topic}
            onChange={(e) => setRaw({ ...raw, topic: e.target.value })}
          />
        )}
        {audienceType === "countries" && (
          <Input
            placeholder="ISO codes, comma separated (MY, SG, ID)"
            value={raw.countries}
            onChange={(e) => setRaw({ ...raw, countries: e.target.value })}
          />
        )}
        {audienceType === "cities" && (
          <Input
            placeholder="City names, comma separated"
            value={raw.cities}
            onChange={(e) => setRaw({ ...raw, cities: e.target.value })}
          />
        )}
        {audienceType === "club" && (
          <Input
            placeholder="club_id (uuid)"
            value={raw.clubId}
            onChange={(e) => setRaw({ ...raw, clubId: e.target.value })}
          />
        )}
        {audienceType === "tournament_participants" && (
          <Input
            placeholder="tournament_id (uuid)"
            value={raw.tournamentId}
            onChange={(e) => setRaw({ ...raw, tournamentId: e.target.value })}
          />
        )}
        {audienceType === "session" && (
          <Input
            placeholder="session_id (uuid)"
            value={raw.sessionId}
            onChange={(e) => setRaw({ ...raw, sessionId: e.target.value })}
          />
        )}
        {audienceType === "tokens" && (
          <textarea
            placeholder="User IDs (uuid), one per line or comma separated"
            value={raw.tokens}
            onChange={(e) => setRaw({ ...raw, tokens: e.target.value })}
            rows={3}
            className="w-full rounded-md border border-emerald-500/20 bg-[#02080a] px-3 py-2 text-sm text-emerald-50"
          />
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={runPreview}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-4 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/10"
          >
            <Users className="h-4 w-4" /> Preview reach
          </button>
          {preview && (
            <p className="text-sm text-emerald-200/80">
              {preview.users === null ? "All" : preview.users.toLocaleString()} users ·{" "}
              {preview.devices.toLocaleString()} devices
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => save(true)}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Queue now
        </button>
        <button
          onClick={() => save(false)}
          disabled={busy || !scheduledAt}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-5 py-2.5 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-60"
        >
          <Calendar className="h-4 w-4" /> Schedule
        </button>
      </div>
    </div>
  );
}
