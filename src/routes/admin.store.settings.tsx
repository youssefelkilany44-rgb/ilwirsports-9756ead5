import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import {
  getStoreWhatsappNumber,
  setStoreWhatsappNumber,
} from "@/lib/store-settings.functions";
import {
  BADGE_TYPES,
  BADGE_FLAG_KEY,
  useBadgeSettings,
} from "@/lib/store-badge-settings";
import { BADGE_LABEL } from "@/lib/store-badges";
import { getStoreFeedPreview } from "@/lib/store-feed.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { Loader2 } from "lucide-react";


export const Route = createFileRoute("/admin/store/settings")({
  component: StoreSettingsPage,
});

function StoreSettingsPage() {
  const getFn = useServerFn(getStoreWhatsappNumber);
  const setFn = useServerFn(setStoreWhatsappNumber);
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["store-whatsapp"],
    queryFn: () => getFn(),
  });

  const [value, setValue] = useState("");
  useEffect(() => {
    if (data?.whatsapp_number != null) setValue(data.whatsapp_number);
  }, [data?.whatsapp_number]);

  const save = useMutation({
    mutationFn: () =>
      setFn({ data: { whatsapp_number: value.trim() === "" ? null : value.trim() } }),
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["store-whatsapp"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save"),
  });

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="font-display text-2xl font-bold text-emerald-50">Store settings</h1>
      <p className="mt-1 text-sm text-emerald-100/60">
        Public contact details surfaced on checkout & orders.
      </p>

      <div className="mt-6 rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
        <Label htmlFor="wa">WhatsApp order number</Label>
        <Input
          id="wa"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="+60179242617"
          inputMode="tel"
          className="mt-2"
        />
        <p className="mt-2 text-xs text-emerald-100/50">
          E.164 format only (e.g. <code>+60179242617</code>). Leave blank to hide the
          WhatsApp button.
        </p>
        <Button
          className="mt-4"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>

      <BadgeSettingsPanel />
      <ChannelFeedsPanel />
    </div>
  );
}

function ChannelFeedsPanel() {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://ilwirsports.app";
  const feeds = [
    { label: "Google Merchant (XML)", path: "/api/public/store-feed/google.xml" },
    { label: "Meta / Facebook / Instagram (CSV)", path: "/api/public/store-feed/meta.csv" },
    { label: "TikTok Catalog (CSV)", path: "/api/public/store-feed/tiktok.csv" },
  ];
  return (
    <div className="mt-6 rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
      <h2 className="font-display text-lg font-bold text-emerald-50">Channel feeds</h2>
      <p className="mt-1 text-xs text-emerald-100/60">
        Submit these URLs to Google Merchant, Meta Catalog, or TikTok Catalog. Only
        active, published products with real stock are included.
      </p>
      <div className="mt-4 space-y-2">
        {feeds.map((f) => {
          const url = `${origin}${f.path}`;
          return (
            <div
              key={f.path}
              className="flex flex-col gap-2 rounded-lg border border-emerald-900/20 bg-black/20 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-emerald-50">{f.label}</div>
                <div className="mt-0.5 break-all text-[11px] text-emerald-100/60">
                  <a href={url} target="_blank" rel="noreferrer" className="hover:text-emerald-200">
                    {url}
                  </a>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const ok = await copyTextWithFallback(url);
                    if (ok) toast.success(`${f.label} URL copied`);
                    else toast.error("Copy failed — select and copy manually");
                  }}
                >
                  Copy URL
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  asChild
                >
                  <a href={url} target="_blank" rel="noreferrer">Download feed</a>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      <FeedPreview />
    </div>
  );
}

const SKIP_REASON_LABELS: Record<string, string> = {
  "missing slug/title": "Missing slug or title",
  "not yet published": "Unpublished / scheduled",
  "no image": "No image or video poster",
  "no variants": "Out of stock (no purchasable variants)",
};

function labelForReason(reason: string) {
  if (SKIP_REASON_LABELS[reason]) return SKIP_REASON_LABELS[reason];
  if (reason.startsWith("status=")) {
    const s = reason.slice("status=".length);
    if (s === "draft") return "Draft";
    if (s === "hidden" || s === "archived") return "Hidden / archived";
    return `Status: ${s}`;
  }
  return reason;
}

function FeedPreview() {
  const previewFn = useServerFn(getStoreFeedPreview);
  const qc = useQueryClient();
  const SERVER_ENDPOINT = "server fn: getStoreFeedPreview";
  const { data, isLoading, isFetching, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["store-feed-preview"],
    queryFn: () => previewFn({ data: { limit: 5 } }),
    staleTime: 60_000,
  });

  const [regenerating, setRegenerating] = useState(false);
  const regenerate = async () => {
    setRegenerating(true);
    try {
      await qc.invalidateQueries({ queryKey: ["store-feed-preview"] });
      const res = await refetch();
      if (import.meta.env.DEV) {
        console.log("[store-feed-preview] regenerated", {
          endpoint: SERVER_ENDPOINT,
          included: res.data?.included,
          skipped: res.data?.skipped,
          etag: res.data?.etag,
          lastModified: res.data?.lastModified,
          error: res.error,
        });
      }
      if (res.error) {
        toast.error("Feed regenerate failed", {
          description: `${SERVER_ENDPOINT} — ${(res.error as any)?.message ?? "unknown error"}`,
        });
      } else if (res.data) {
        toast.success(`Feed refreshed · ${res.data.included} included · ${res.data.skipped} skipped`);
      }
    } catch (e: any) {
      toast.error("Feed regenerate failed", {
        description: `${SERVER_ENDPOINT} — ${e?.message ?? String(e)}`,
      });
    } finally {
      setRegenerating(false);
    }
  };

  const skipBreakdown = (() => {
    const counts = new Map<string, number>();
    for (const s of (data?.skippedSample ?? []) as Array<{ reason: string }>) {
      counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  })();

  const busy = isFetching || regenerating;

  return (
    <div className="mt-4 rounded-lg border border-emerald-900/20 bg-black/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-emerald-100/70">
          Feed preview
          {dataUpdatedAt ? (
            <span className="ml-2 font-normal normal-case text-emerald-100/40">
              updated {new Date(dataUpdatedAt).toLocaleTimeString()}
            </span>
          ) : null}
          <div className="mt-0.5 font-normal normal-case text-[10px] text-emerald-100/40">
            Endpoint: <code>{SERVER_ENDPOINT}</code>
          </div>
        </div>
        <Button size="sm" variant="ghost" disabled={busy} onClick={regenerate}>
          {busy ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              Regenerating…
            </span>
          ) : (
            "Regenerate"
          )}
        </Button>
      </div>
      {isLoading ? (
        <div className="mt-2 text-xs text-emerald-100/50">Loading…</div>
      ) : error ? (
        <div className="mt-2 text-xs text-red-300">
          {SERVER_ENDPOINT} — {(error as any)?.message ?? "Could not load preview"}
        </div>
      ) : data ? (
        <>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-emerald-100/70">
            <span>
              Included: <b className="text-emerald-50">{data.included}</b>
            </span>
            <span>
              Skipped: <b className="text-emerald-50">{data.skipped}</b>
            </span>
            <span className="truncate">ETag: <code>{data.etag}</code></span>
            <span>Last-Modified: {data.lastModified}</span>
          </div>
          {data.sample.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[11px] text-emerald-100/80">
                <thead className="text-emerald-100/50">
                  <tr>
                    <th className="pr-2 text-left">Title</th>
                    <th className="pr-2 text-left">Price</th>
                    <th className="pr-2 text-left">Availability</th>
                    <th className="pr-2 text-left">Size/Color</th>
                    <th className="text-left">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sample.map((s: any) => (
                    <tr key={s.id} className="border-t border-emerald-900/20">
                      <td className="max-w-[220px] truncate pr-2 py-1">{s.title}</td>
                      <td className="pr-2 py-1">{s.price}</td>
                      <td className="pr-2 py-1">{s.availability}</td>
                      <td className="pr-2 py-1">
                        {[s.size, s.color].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="max-w-[240px] truncate py-1">
                        <a href={s.link} className="text-emerald-300 hover:underline" target="_blank" rel="noreferrer">
                          {s.link}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.skipped > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-100/60">
                Why products were skipped
              </div>
              {skipBreakdown.length > 0 ? (
                <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-emerald-100/70">
                  {skipBreakdown.map(([reason, count]) => (
                    <li key={reason} className="rounded bg-emerald-900/20 px-2 py-0.5">
                      {labelForReason(reason)}: <b className="text-emerald-50">{count}</b>
                    </li>
                  ))}
                  {data.skipped > (data.skippedSample?.length ?? 0) && (
                    <li className="text-emerald-100/40">
                      + {data.skipped - (data.skippedSample?.length ?? 0)} more (sample of {data.skippedSample.length} shown)
                    </li>
                  )}
                </ul>
              ) : (
                <div className="mt-1 text-[11px] text-emerald-100/50">No sample available.</div>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}



function BadgeSettingsPanel() {
  const enabled = useBadgeSettings();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (type: (typeof BADGE_TYPES)[number], next: boolean) => {
    setBusy(type);
    try {
      const key = BADGE_FLAG_KEY(type);
      const { error } = await supabase
        .from("feature_flags")
        .upsert(
          {
            key,
            enabled: next,
            status: "coming_soon",
            title: `Badge: ${BADGE_LABEL[type]}`,
            message: null,
          },
          { onConflict: "key" },
        );
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["badge-settings"] });
      toast.success(`${BADGE_LABEL[type]} badge ${next ? "enabled" : "hidden"}`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not update badge");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
      <h2 className="font-display text-lg font-bold text-emerald-50">
        Product badges
      </h2>
      <p className="mt-1 text-xs text-emerald-100/60">
        Toggle any badge off to hide it globally across the storefront and
        product pages. Changes apply within seconds via realtime.
      </p>
      <div className="mt-4 space-y-3">
        {BADGE_TYPES.map((b) => (
          <div
            key={b}
            className="flex items-center justify-between rounded-lg border border-emerald-900/20 bg-black/20 px-3 py-2"
          >
            <div>
              <div className="text-sm font-semibold text-emerald-50">
                {BADGE_LABEL[b]}
              </div>
              <div className="text-[11px] text-emerald-100/50">
                Rule key: <code>{b}</code>
              </div>
            </div>
            <Switch
              checked={enabled[b] !== false}
              disabled={busy === b}
              onCheckedChange={(v) => toggle(b, !!v)}
              aria-label={`Toggle ${BADGE_LABEL[b]}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
