import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { MarketingEmailCampaignPanel } from "@/components/admin/MarketingEmailCampaignPanel";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Loader2,
  Send,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Users,
  Trash2,
  Pencil,
  Save,
  XCircle,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { getFcmStatus } from "@/lib/fcm.functions";
import {
  previewAudienceCount,
  dispatchCampaignNow,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  listMonitoring,
  sendTestCampaign,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import { ALL_DEEP_LINK_TYPES, type DeepLinkTargetType, resolveDeepLink } from "@/lib/deep-link";

import { validateCampaignSearch } from "@/lib/campaign-search";

export const Route = createFileRoute("/admin/notifications/campaigns")({
  head: () => ({ meta: [{ title: "Campaign Center · ILWIR Admin" }] }),
  validateSearch: validateCampaignSearch,
  component: CampaignCenter,
});

type AudienceType = AudienceInput["type"];
type MembershipTier = "free" | "plus" | "pro" | "elite";

const MEMBERSHIP_TIERS: MembershipTier[] = ["free", "plus", "pro", "elite"];

const AUDIENCE_TYPES: { value: AudienceType; label: string }[] = [
  { value: "all", label: "All subscribers" },
  { value: "members", label: "All members" },
  { value: "admins", label: "Admins only" },
  { value: "topic", label: "FCM topic" },
  { value: "countries", label: "Countries" },
  { value: "cities", label: "Cities" },
  { value: "sports", label: "Sports" },
  { value: "tiers", label: "Membership tiers" },
  { value: "store_buyers", label: "Store buyers" },
  { value: "club", label: "Club members" },
  { value: "club_members", label: "All club members" },
  { value: "tournament_participants", label: "Tournament participants" },
  { value: "session", label: "Session participants" },
  { value: "tokens", label: "Specific user IDs" },
];

const CATEGORIES = [
  "general",
  "sessions",
  "clubs",
  "tournaments",
  "messages",
  "mentions",
  "deen",
  "store",
  "promos",
  "orders",
  "nearby",
  "drops",
  "achievements",
  "host_updates",
  "referrals",
] as const;

type TemplateState = {
  title: string;
  body: string;
  category: (typeof CATEGORIES)[number];
  deepLinkType: DeepLinkTargetType;
};

const TEMPLATES: { id: string; label: string; preset: TemplateState }[] = [
  {
    id: "weekly-digest",
    label: "Weekly digest",
    preset: {
      title: "Your week on ILWIR",
      body: "New sessions, clubs and tournaments matched to your style — tap to explore.",
      category: "general",
      deepLinkType: "notifications",
    },
  },
  {
    id: "tournament-open",
    label: "Tournament open",
    preset: {
      title: "Registration is open",
      body: "Spots fill fast — secure your slot before the bracket locks.",
      category: "tournaments",
      deepLinkType: "tournament",
    },
  },
  {
    id: "club-broadcast",
    label: "Club broadcast",
    preset: {
      title: "From your club",
      body: "Big announcement inside — open to read the details.",
      category: "clubs",
      deepLinkType: "club",
    },
  },
  {
    id: "store-drop",
    label: "Store drop",
    preset: {
      title: "Limited drop just landed",
      body: "Restocks are limited. Tap to grab yours.",
      category: "store",
      deepLinkType: "store",
    },
  },
];

function FcmBanner() {
  const fetchStatus = useServerFn(getFcmStatus);
  const { data } = useQuery({ queryKey: ["fcm-status"], queryFn: () => fetchStatus() });
  if (!data) return null;
  const missing = Object.entries(data)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length === 0)
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-4 text-sm text-foreground">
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
    sportIds: string;
    tiers: MembershipTier[];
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
      const list = raw.countries
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return list.length ? { type, countries: list } : null;
    }
    case "cities": {
      const list = raw.cities
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return list.length ? { type, cities: list } : null;
    }
    case "sports": {
      const ids = [...new Set(raw.sportIds.split(/[\s,]+/).map((value) => value.trim()).filter(Boolean))];
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      return ids.length > 0 && ids.length <= 20 && ids.every((id) => uuid.test(id))
        ? { type, sport_ids: ids }
        : null;
    }
    case "tiers":
      return raw.tiers.length > 0 ? { type, tiers: [...new Set(raw.tiers)] } : null;
    case "store_buyers":
    case "club_members":
      return { type };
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

function audienceToRaw(a: AudienceInput | null): {
  type: AudienceType;
  raw: ReturnType<typeof initialRaw>;
} {
  const raw = initialRaw();
  if (!a) return { type: "all", raw };
  switch (a.type) {
    case "all":
    case "members":
    case "admins":
    case "store_buyers":
    case "club_members":
      break;
    case "topic":
      raw.topic = a.topic;
      break;
    case "countries":
      raw.countries = a.countries.join(", ");
      break;
    case "cities":
      raw.cities = a.cities.join(", ");
      break;
    case "sports":
      raw.sportIds = a.sport_ids.join(", ");
      break;
    case "tiers":
      raw.tiers = [...a.tiers];
      break;
    case "club":
      raw.clubId = a.club_id;
      break;
    case "tournament_participants":
      raw.tournamentId = a.tournament_id;
      break;
    case "session":
      raw.sessionId = a.session_id;
      break;
    case "tokens":
      raw.tokens = a.user_ids.join("\n");
      break;
  }
  return { type: a.type, raw };
}

function initialRaw() {
  return {
    topic: "",
    countries: "",
    cities: "",
    sportIds: "",
    tiers: [] as MembershipTier[],
    clubId: "",
    tournamentId: "",
    sessionId: "",
    tokens: "",
  };
}

/** Convert a <input type="datetime-local"> value to an ISO string with offset. */
function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Convert an ISO string back to the local form value <datetime-local> expects. */
function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

type EditingCampaign = {
  id: string;
  title: string;
  body: string;
  category: (typeof CATEGORIES)[number];
  scheduled_at: string | null;
  audience: AudienceInput;
  deep_link_target: { type: string; id?: string | null };
} | null;

function CampaignCenter() {
  const search = Route.useSearch();
  const previewFn = useServerFn(previewAudienceCount);
  const dispatchFn = useServerFn(dispatchCampaignNow);
  const createFn = useServerFn(createCampaign);
  const testSendFn = useServerFn(sendTestCampaign);
  const updateFn = useServerFn(updateCampaign);
  const deleteFn = useServerFn(deleteCampaign);
  const listFn = useServerFn(listMonitoring);

  const drafts = useQuery({
    queryKey: ["campaigns-drafts"],
    queryFn: () => listFn({ data: { limit: 100 } }),
    refetchInterval: 20_000,
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("general");
  const [scheduledAt, setScheduledAt] = useState("");
  const [audienceType, setAudienceType] = useState<AudienceType>(search.recipientId ? "tokens" : "all");
  const [raw, setRaw] = useState(() => ({ ...initialRaw(), tokens: search.recipientId ?? "" }));
  const [deepLinkType, setDeepLinkType] = useState<DeepLinkTargetType>("notifications");
  const [deepLinkId, setDeepLinkId] = useState("");
  const [preview, setPreview] = useState<{ users: number | null; devices: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!search.productSlug && !search.recipientId) return;
    setEditingId(null);
    setTitle("");
    setBody("");
    setCategory("promos");
    setScheduledAt("");
    setAudienceType(search.recipientId ? "tokens" : "store_buyers");
    setRaw({ ...initialRaw(), tokens: search.recipientId ?? "" });
    setDeepLinkType("store");
    setDeepLinkId(search.productSlug ?? "");
    setPreview(null);
  }, [search.productSlug, search.recipientId]);

  const resolvedUrl = useMemo(() => {
    try {
      return resolveDeepLink({ type: deepLinkType, id: deepLinkId || undefined }).path;
    } catch {
      return null;
    }
  }, [deepLinkType, deepLinkId]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setBody("");
    setCategory(search.recipientId ? "promos" : "general");
    setScheduledAt("");
    setAudienceType(search.recipientId ? "tokens" : "all");
    setRaw({ ...initialRaw(), tokens: search.recipientId ?? "" });
    setDeepLinkType("notifications");
    setDeepLinkId("");
    setPreview(null);
  }

  function applyTemplate(id: string) {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    setTitle(t.preset.title);
    setBody(t.preset.body);
    setCategory(t.preset.category);
    setDeepLinkType(t.preset.deepLinkType);
    toast.success(`Loaded template: ${t.label}`);
  }

  function loadForEdit(c: EditingCampaign) {
    if (!c) return;
    if (search.recipientId && (c.audience.type !== "tokens" || c.audience.user_ids.length !== 1 || c.audience.user_ids[0] !== search.recipientId)) {
      toast.error("Open Campaign Center without the selected-account link to edit a different audience.");
      return;
    }
    setEditingId(c.id);
    setTitle(c.title);
    setBody(c.body);
    setCategory(c.category);
    setScheduledAt(isoToLocalInput(c.scheduled_at));
    const a = audienceToRaw(c.audience);
    setAudienceType(a.type);
    setRaw(a.raw);
    setDeepLinkType((c.deep_link_target.type as DeepLinkTargetType) ?? "notifications");
    setDeepLinkId(c.deep_link_target.id ?? "");
    setPreview(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function runPreview() {
    const audience: AudienceInput | null = search.recipientId ? { type: "tokens", user_ids: [search.recipientId] } : buildAudience(audienceType, raw);
    if (!audience) return toast.error("Audience inputs are incomplete");
    try {
      const r = await previewFn({ data: { audience } });
      setPreview({ users: r.users, devices: r.devices });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function save(mode: "draft" | "schedule" | "now") {
    if (!title.trim() || !body.trim()) return toast.error("Title and body are required");
    if (!resolvedUrl) return toast.error("Deep link is invalid (missing id?)");
    const audience: AudienceInput | null = search.recipientId ? { type: "tokens", user_ids: [search.recipientId] } : buildAudience(audienceType, raw);
    if (!audience) return toast.error("Audience inputs are incomplete");
    const scheduledIso = mode === "schedule" ? localInputToIso(scheduledAt) : null;
    if (mode === "schedule") {
      if (!scheduledIso) return toast.error("Pick a valid schedule date");
      if (new Date(scheduledIso).getTime() < Date.now() + 30_000)
        return toast.error("Schedule must be at least 30 seconds in the future");
    }

    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        url: resolvedUrl,
        category,
        audience,
        deep_link_target: { type: deepLinkType, id: deepLinkId || null },
        scheduled_at: scheduledIso,
      };
      if (editingId) {
        await updateFn({ data: { id: editingId, campaign: payload } });
        if (mode === "now") await dispatchFn({ data: { id: editingId } });
        toast.success(
          mode === "now"
            ? "Updated & queued for delivery"
            : mode === "schedule"
              ? "Updated & rescheduled"
              : "Draft updated",
        );
      } else {
        const res = await createFn({ data: { campaign: payload, sendNow: mode === "now" } });
        toast.success(
          mode === "now"
            ? "Campaign queued for delivery"
            : mode === "schedule"
              ? "Campaign scheduled"
              : "Draft saved",
        );
        if (mode === "now") {
          try {
            await dispatchFn({ data: { id: res.id } });
          } catch (e) {
            toast.warning("Queued but dispatcher ping failed: " + (e as Error).message);
          }
        }
      }
      drafts.refetch();
      resetForm();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendTestToMe() {
    if (!title.trim() || !body.trim()) return toast.error("Title and body are required");
    if (!resolvedUrl) return toast.error("Deep link is invalid (missing id?)");
    if (
      !window.confirm(
        "Queue this test push only to devices registered to your admin account? The selected audience is ignored; your category opt-out and quiet hours still apply.",
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        category,
        deep_link_target: { type: deepLinkType, id: deepLinkId || null },
      };
      const result = await testSendFn({ data: { campaign: payload } });
      if (!result.ok) {
        if (result.code === "no_registered_devices") {
          toast.error("No registered push devices were found for your admin account.");
        } else if (result.code === "audit_failed") {
          toast.error(`The test was not queued because its audit could not be saved. Trace: ${result.trace_id}`);
        } else {
          toast.error(`The test was not queued (${result.code}). Trace: ${result.trace_id}`);
        }
        return;
      }
      if (result.dispatch_pinged) {
        toast.success("Test push queued to your devices. Your category opt-out and quiet hours apply.");
      } else {
        toast.warning("Test is queued; the dispatcher will retry it. Your category opt-out and quiet hours apply.");
      }
      drafts.refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this campaign? This cannot be undone.")) return;
    try {
      await deleteFn({ data: { id } });
      toast.success("Campaign deleted");
      if (editingId === id) resetForm();
      drafts.refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (drafts.isLoading) {
    return (
      <div className="grid min-h-[50dvh] place-items-center text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading campaigns…
        </span>
      </div>
    );
  }

  if (drafts.isError) {
    return (
      <div role="alert" className="mx-auto max-w-xl space-y-3 p-8 text-center">
        <p className="text-sm text-rose-200">Campaigns could not be loaded. Nothing was changed.</p>
        <button
          type="button"
          onClick={() => void drafts.refetch()}
          className="min-h-11 rounded-lg border border-rose-400/40 px-4 text-xs"
        >
          Try again
        </button>
      </div>
    );
  }

  const draftRows = (drafts.data?.campaigns ?? []).filter((c) =>
    ["draft", "scheduled", "cancelled"].includes((c as { status: string }).status),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 pb-24">
      <AdminTabGuide
        title="Campaign Center"
        storageKey="campaigns"
        summary="Compose, schedule, and segment notification campaigns. Campaigns can target topics, user segments, or individual devices and support staggered rollouts."
        bullets={[
          "Always preview the payload — emojis and rich media render differently on iOS vs Android.",
          "Use a small test segment before scheduling a broad send.",
        ]}
      />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-foreground">
            Campaign Center{" "}
            {editingId && (
              <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-muted-foreground">
                Editing
              </span>
            )}
          </h1>
          <p className="text-sm text-foreground/60">
            Audience targeting · scheduling · templates · delivery tracking
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <Link
            to={"/admin/notifications/monitoring" as never}
            className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-muted-foreground hover:bg-emerald-500/10"
          >
            Monitoring
          </Link>
          <Link
            to={"/admin/notifications/deep-link-tester" as never}
            className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-muted-foreground hover:bg-emerald-500/10"
          >
            Deep-Link Tester
          </Link>
        </div>
      </header>

      <FcmBanner />
      <MarketingEmailCampaignPanel />

      {search.productSlug && (
        <p role="status" className="rounded-xl border border-emerald-500/20 bg-card px-4 py-3 text-sm text-muted-foreground">
          Promo link added for {search.productTitle || "the selected product"}: {resolvedUrl ?? "checking link…"}
        </p>
      )}

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-foreground">Message</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Templates:</span>
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyTemplate(t.id)}
                className="rounded-full border border-emerald-500/30 px-3 py-1 text-xs text-foreground hover:bg-emerald-500/10"
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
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
          className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">Category</p>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
              className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">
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

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-card p-6">
        <h2 className="font-display text-lg font-bold text-foreground">Deep link target</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={deepLinkType}
            onChange={(e) => setDeepLinkType(e.target.value as DeepLinkTargetType)}
            className="rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground"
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
        <p className="text-xs text-muted-foreground">
          Resolved URL: <code className="text-emerald-300">{resolvedUrl ?? "— invalid —"}</code>
        </p>
      </section>

      <section className="space-y-4 rounded-2xl border border-emerald-500/15 bg-card p-6">
        <h2 className="font-display text-lg font-bold text-foreground">Audience</h2>
        {search.recipientId && <p role="status" className="break-all text-sm">Exact selected account: {search.recipientId}. This campaign is limited to this account; current permission and delivery policy still apply.</p>}
        <select
          disabled={Boolean(search.recipientId)}
          value={audienceType}
          onChange={(e) => {
            setAudienceType(e.target.value as AudienceType);
            setPreview(null);
          }}
          className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground sm:max-w-xs"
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
        {audienceType === "sports" && (
          <div className="space-y-1.5">
            <label htmlFor="campaign-sport-ids" className="text-sm font-medium text-foreground">
              Sport IDs
            </label>
            <Input
              id="campaign-sport-ids"
              aria-describedby="campaign-sport-ids-help"
              placeholder="Sport UUIDs, comma separated"
              value={raw.sportIds}
              onChange={(e) => setRaw({ ...raw, sportIds: e.target.value })}
            />
            <p id="campaign-sport-ids-help" className="text-xs text-muted-foreground">
              Use sport IDs from the sport catalogue. Preview counts only users with matching sport rows.
            </p>
          </div>
        )}
        {audienceType === "tiers" && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Membership tiers</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {MEMBERSHIP_TIERS.map((tier) => (
                <label key={tier} className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={raw.tiers.includes(tier)}
                    onChange={(e) =>
                      setRaw({
                        ...raw,
                        tiers: e.target.checked
                          ? [...raw.tiers, tier]
                          : raw.tiers.filter((selected) => selected !== tier),
                      })
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                  {tier[0].toUpperCase() + tier.slice(1)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {audienceType === "store_buyers" && (
          <p className="text-sm text-muted-foreground">
            Buyers are selected from orders paid or fulfilled. Guest orders are excluded.
          </p>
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
            readOnly={Boolean(search.recipientId)}
            onChange={(e) => setRaw({ ...raw, tokens: e.target.value })}
            rows={3}
            className="w-full rounded-md border border-emerald-500/20 bg-background px-3 py-2 text-sm text-foreground"
          />
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={runPreview}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-4 py-2 text-sm font-semibold text-foreground hover:bg-emerald-500/10"
          >
            <Users className="h-4 w-4" /> Preview reach
          </button>
          {preview && (
            <p className="text-sm text-muted-foreground/80">
              {preview.users === null ? "All" : preview.users.toLocaleString()} users ·{" "}
              {preview.devices.toLocaleString()} devices
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={sendTestToMe}
          disabled={busy}
          title="Sends only to the devices registered to your signed-in admin account."
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-emerald-500/10 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send test to me
        </button>
        <button
          onClick={() => {
            // Mass sends go to real devices with one click and no undo.
            // Require an explicit confirm naming the reach (preview first).
            const reach =
              preview != null
                ? `${preview.users === null ? "ALL" : preview.users.toLocaleString()} users · ${preview.devices.toLocaleString()} devices`
                : "UNKNOWN reach (run Preview reach first)";
            if (
              !window.confirm(
                `Queue this push campaign NOW to ${reach}? There is no undo once dispatch starts.`,
              )
            ) {
              return;
            }
            save("now");
          }}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {editingId ? "Update & queue" : "Queue now"}
        </button>
        <button
          onClick={() => save("schedule")}
          disabled={busy || !scheduledAt}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-emerald-500/10 disabled:opacity-60"
        >
          <Calendar className="h-4 w-4" /> {editingId ? "Update & reschedule" : "Schedule"}
        </button>
        <button
          onClick={() => save("draft")}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-emerald-500/10 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {editingId ? "Save draft" : "Save as draft"}
        </button>
        {editingId && (
          <button
            onClick={resetForm}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/20 px-5 py-2.5 text-sm text-muted-foreground hover:bg-emerald-500/10"
          >
            <XCircle className="h-4 w-4" /> Cancel edit
          </button>
        )}
      </div>

      <section className="space-y-3 rounded-2xl border border-emerald-500/15 bg-card p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-foreground">
            Drafts & scheduled ({draftRows.length})
          </h2>
        </div>
        <div className="divide-y divide-emerald-500/10">
          {draftRows.map((c) => {
            const row = c as unknown as {
              id: string;
              title: string;
              // Persisted message copy: must be bound into the editor —
              // updateCampaign overwrites the row, so dropping this field
              // here would wipe the body on the next unrelated edit.
              body?: string | null;
              status: string;
              scheduled_at: string | null;
              audience: AudienceInput;
              category: string | null;
              created_at: string;
              deep_link_target?: { type: string; id?: string | null } | null;
            };
            return (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{row.title}</p>
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {row.status} · {row.category ?? "general"} ·{" "}
                    {row.scheduled_at
                      ? `for ${new Date(row.scheduled_at).toLocaleString()}`
                      : `created ${new Date(row.created_at).toLocaleString()}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      loadForEdit({
                        id: row.id,
                        title: row.title,
                        // Bind persisted copy: a hardcoded "" here would
                        // overwrite the message body on save (C1 data loss).
                        body: row.body ?? "",
                        category: (CATEGORIES.includes(row.category as (typeof CATEGORIES)[number])
                          ? row.category
                          : "general") as (typeof CATEGORIES)[number],
                        scheduled_at: row.scheduled_at,
                        audience: row.audience,
                        deep_link_target: row.deep_link_target ?? {
                          type: "notifications",
                          id: null,
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 px-2.5 py-1 text-xs text-muted-foreground hover:bg-emerald-500/10"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    onClick={() => onDelete(row.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs text-rose-200 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            );
          })}
          {draftRows.length === 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No drafts or scheduled campaigns yet.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
