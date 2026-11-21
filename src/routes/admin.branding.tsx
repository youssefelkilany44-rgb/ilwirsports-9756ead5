import type { ReactNode } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, Loader2, CheckCircle2, ImageIcon, Smartphone, Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { generateIconSet, hashBlob, ICON_SET } from "@/lib/icon-resize";
import { refreshPublishedBranding } from "@/lib/public-branding.functions";
import {
  FALLBACK_PUBLIC_BRANDING,
  socialForRoute,
  versionedSocialShareUrl,
  type PublishedBranding,
  type SocialSlot,
} from "@/lib/public-branding";
import { BrandingSocialUploadCard } from "@/components/admin/BrandingSocialUploadCard";

export const Route = createFileRoute("/admin/branding")({
  head: () => ({ meta: [{ title: "App Identity · ILWIR Admin" }] }),
  component: BrandingPage,
});

type HistoricalAsset = { id: string; version_hash: string; active: boolean; created_at: string };
type HistoricalSocialAsset = HistoricalAsset & { slot: string };

type ActiveAsset = {
  id: string;
  version_hash: string;
  master_icon_path: string;
  generated_paths: Record<string, string>;
  created_at: string;
};

function publicUrl(path: string): string {
  const { data } = supabase.storage.from("branding").getPublicUrl(path);
  return data.publicUrl;
}

function BrandingPage() {
  const router = useRouter();
  const [active, setActive] = useState<ActiveAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const [published, setPublished] = useState<PublishedBranding>(FALLBACK_PUBLIC_BRANDING);
  const [publishedStatus, setPublishedStatus] = useState<"checking" | "confirmed" | "fallback">(
    "checking",
  );
  const [iconHistory, setIconHistory] = useState<HistoricalAsset[]>([]);
  const [socialHistory, setSocialHistory] = useState<HistoricalSocialAsset[]>([]);
  const [historyAvailable, setHistoryAvailable] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [clearingIcon, setClearingIcon] = useState(false);
  // The deployed PWA manifest is the source of truth for installed icons.
  // Branding storage may have zero active rows even when static icons are live.
  const [currentManifestIcon, setCurrentManifestIcon] = useState(FALLBACK_PUBLIC_BRANDING.icon192);
  const [manifestState, setManifestState] = useState<"loading" | "live" | "unavailable">("loading");
  const fileRef = useRef<HTMLInputElement>(null);
  const refreshSequence = useRef(0);

  // Use the uncached POST projection so the admin screen never needs a hard
  // browser reload to see a committed image. Ignore out-of-order older reads.
  const refreshPublished = useCallback(async (): Promise<PublishedBranding> => {
    const request = ++refreshSequence.current;
    try {
      const next = await refreshPublishedBranding();
      if (next.source !== "database") {
        throw new Error("The latest published branding record could not be confirmed.");
      }
      if (request === refreshSequence.current) {
        setPublished(next);
        setPublishedStatus("confirmed");
      }
      return next;
    } catch (error) {
      if (request === refreshSequence.current) setPublishedStatus("fallback");
      throw error;
    }
  }, []);

  useEffect(() => {
    void refreshPublished().catch(() => {});
  }, [refreshPublished]);

  const loadHistory = useCallback(async () => {
    const [icons, social] = await Promise.all([
      supabase
        .from("branding_assets")
        .select("id,version_hash,active,created_at")
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("branding_social_assets" as never)
        .select("id,slot,version_hash,active,created_at")
        .order("created_at", { ascending: false })
        .limit(24),
    ]);
    if (!icons.error) setIconHistory((icons.data ?? []) as HistoricalAsset[]);
    if (!social.error) setSocialHistory((social.data ?? []) as HistoricalSocialAsset[]);
    setHistoryAvailable(!social.error);
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // The current tab refreshes directly after the database confirms a write.
  // Other open admin tabs get a same-origin event; visible pages also poll as
  // a fallback when a different device publishes new imagery.
  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refreshPublished().catch(() => {});
      void loadHistory().catch(() => {});
    };
    const interval = window.setInterval(refreshVisible, 12_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("ilwir-branding-updated")
        : null;
    channel?.addEventListener("message", refreshVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
      channel?.removeEventListener("message", refreshVisible);
      channel?.close();
    };
  }, [refreshPublished, loadHistory]);

  const afterPublished = useCallback(
    async (expected?: { slot: SocialSlot; version: string }) => {
      const [confirmed] = await Promise.all([refreshPublished(), loadHistory()]);
      if (expected && confirmed.social[expected.slot]?.version !== expected.version) {
        throw new Error("Upload saved, but the updated live preview is not confirmed yet.");
      }
      // Commit's confirmed response wins over a concurrently running poll.
      refreshSequence.current += 1;
      setPublished(confirmed);
      setPublishedStatus("confirmed");
      // TanStack documents sync invalidation to await new root/head loader data.
      await router.invalidate({ sync: true }).catch(() => {});
      try {
        const channel = new BroadcastChannel("ilwir-branding-updated");
        channel.postMessage({ type: "refresh" });
        channel.close();
      } catch {
        // Poll/focus refresh stays available when BroadcastChannel is blocked.
      }
    },
    [refreshPublished, loadHistory, router],
  );

  const restoreAsset = async (kind: "icon" | "social", row: HistoricalAsset) => {
    if (
      !window.confirm(
        `Restore previous ${kind} version ${row.version_hash}? This changes the public appearance; installed-app and social caches may refresh later.`,
      )
    )
      return;
    setRestoring(row.id);
    try {
      const rpc = kind === "icon" ? "restore_branding_icon" : "restore_branding_social_asset";
      const { error } = await supabase.rpc(rpc as never, { p_id: row.id } as never);
      if (error) throw error;
      await Promise.all([loadActive(), afterPublished()]);
      refreshManifest();
      toast.success("Previous published branding restored. Verify the public URLs.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not restore previous asset.");
    } finally {
      setRestoring(null);
    }
  };

  const clearActiveIcon = async () => {
    if (!active || busy || clearingIcon) return;
    if (
      !window.confirm(
        "Unpublish this master icon and revert to the built-in app icon? The uploaded files and history will be kept for restoration.",
      )
    )
      return;
    setClearingIcon(true);
    try {
      const { error } = await supabase.rpc("clear_branding_icon" as never);
      if (error) throw error;
      await Promise.all([loadActive(), afterPublished()]);
      refreshManifest();
      toast.success("Master icon unpublished. Earlier versions remain restorable.");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Unable to unpublish master icon.");
    } finally {
      setClearingIcon(false);
    }
  };

  const loadActive = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("branding_assets")
      .select("id, version_hash, master_icon_path, generated_paths, created_at")
      .eq("active", true)
      .maybeSingle();
    if (error) toast.error("Failed to load branding");
    setActive((data as unknown as ActiveAsset) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadActive();
  }, [loadActive]);

  const refreshManifest = useCallback(() => {
    let cancelled = false;
    void fetch("/manifest.webmanifest", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("manifest_unavailable");
        return res.json();
      })
      .then((manifest: { icons?: Array<{ src?: string; sizes?: string }> }) => {
        if (cancelled) return;
        const icon = manifest.icons?.find((entry) => entry.sizes === "192x192");
        // Refuse third-party, protocol-relative and data image URLs.
        if (icon?.src && /^\/(?!\/)[a-z0-9/_-]+\.png(?:\?[a-z0-9=&_-]+)?$/i.test(icon.src)) {
          setCurrentManifestIcon(icon.src);
          setManifestState("live");
        } else setManifestState("unavailable");
      })
      .catch(() => {
        if (!cancelled) setManifestState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => refreshManifest(), [refreshManifest]);

  const handleUpload = useCallback(
    async (file: File) => {
      try {
        if (file.type !== "image/png") {
          toast.error("Use a PNG master icon, at least 512×512.");
          return;
        }
        setBusy(true);
        setProgress("Generating icon set…");
        const blobs = await generateIconSet(file);

        // Use 512 PNG as canonical hash source for version
        const canonical = blobs["icon-512.png"];
        const version = await hashBlob(canonical);
        const basePath = `sets/${version}`;

        setProgress("Uploading master icon…");
        const masterPath = `${basePath}/master.png`;
        const masterUp = await supabase.storage
          .from("branding")
          .upload(masterPath, file, { upsert: false, contentType: "image/png" });
        if (masterUp.error && String(masterUp.error.statusCode) !== "409") throw masterUp.error;

        const generatedPaths: Record<string, string> = {};
        const total = Object.keys(blobs).length;
        let i = 0;
        for (const [filename, blob] of Object.entries(blobs)) {
          i++;
          setProgress(`Uploading ${filename} (${i}/${total})…`);
          const path = `${basePath}/${filename}`;
          const up = await supabase.storage
            .from("branding")
            .upload(path, blob, { upsert: false, contentType: "image/png" });
          if (up.error && String(up.error.statusCode) !== "409") throw up.error;
          generatedPaths[filename] = path;
        }

        setProgress("Saving asset record…");
        // Publishing is a single admin-guarded DB transaction. On failure
        // the previous icon remains active; uploaded bytes remain unreferenced.
        const { error: publishError } = await supabase.rpc(
          "publish_branding_icon" as never,
          {
            p_version_hash: version,
            p_master_icon_path: masterPath,
            p_generated_paths: generatedPaths,
          } as never,
        );
        if (publishError) throw publishError;

        toast.success(
          "Icon published. Public manifest and browser-tab icons use the new version. Installed-app icons refresh on the device's schedule.",
        );
        await Promise.all([loadActive(), afterPublished()]);
        refreshManifest();
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setBusy(false);
        setProgress("");
        if (fileRef.current) fileRef.current.value = "";
      }
    },
    [loadActive, refreshManifest, afterPublished],
  );

  const copyNewShareLink = async (route: "global" | "play") => {
    const asset = socialForRoute(published, route);
    try {
      await navigator.clipboard.writeText(versionedSocialShareUrl(route, asset));
      toast.success(
        "Versioned link copied. It may prompt a fresh preview; old WhatsApp cards do not change.",
      );
    } catch {
      toast.error("Could not copy the link. Allow clipboard access or open the public page.");
    }
  };

  const globalWide = socialForRoute(published, "global");
  const playWide = socialForRoute(published, "play");
  const servedSlots: Array<{ slot: SocialSlot; label: string }> = [
    { slot: "global_portrait", label: "Global portrait · preferred 1080×1350 (4:5)" },
    { slot: "play_wide", label: "/play wide · 1200×630" },
    { slot: "play_portrait", label: "/play portrait · preferred 1080×1350 (4:5)" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6 pb-24">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
          Branding · App Identity
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-foreground">App Icon</h1>
        <p className="mt-2 max-w-2xl text-sm text-foreground/60">
          Upload one master icon (PNG, at least 512×512). Its generated icons are published to the
          live manifest and site metadata together. Installed PWA launcher icons still refresh under
          browser and operating-system rules; they cannot be changed instantly on every phone. The
          current public URLs are shown below.
        </p>
      </header>

      <section
        aria-label="Deployed public branding"
        className="rounded-2xl border border-emerald-500/20 bg-card/70 p-5"
      >
        <h2 className="font-display text-lg font-semibold text-pearl">
          Currently served to visitors
        </h2>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          These URLs are assembled from the latest published branding records; they differ from a
          file that merely finished uploading. Opening an image checks the public asset. Third-party
          social preview services can keep older cached screenshots after publication.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4">
            <p className="mb-3 text-xs font-semibold text-gold">PWA icon · manifest 192×192</p>
            <img
              src={currentManifestIcon}
              alt="Current public ILWIR SPORTS app icon"
              className="h-24 w-24 rounded-2xl object-contain ring-1 ring-white/10"
            />
            <p role="status" className="mt-3 text-[11px] text-muted-foreground">
              {manifestState === "live"
                ? "Loaded from live manifest"
                : manifestState === "loading"
                  ? "Checking live manifest…"
                  : "Manifest could not be confirmed; showing last known public path"}
            </p>
            <a
              href={currentManifestIcon}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center break-all text-xs text-emerald-300 underline underline-offset-2"
            >
              Open current icon file
            </a>
          </div>
          <div className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4">
            <p className="mb-3 text-xs font-semibold text-gold">
              Default WhatsApp / Open Graph image · {globalWide.width}×{globalWide.height}
            </p>
            <img
              src={globalWide.url}
              alt="Published ILWIR SPORTS default link-sharing preview graphic"
              className={`rounded-lg border border-border/60 ${globalWide.height > globalWide.width ? "mx-auto max-h-72 w-auto max-w-full object-contain" : "aspect-[40/21] w-full object-contain"}`}
              loading="lazy"
            />
            <a
              href={globalWide.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-xs text-emerald-300 underline underline-offset-2"
            >
              Open default OG image file
            </a>
            <button
              type="button"
              onClick={() => void copyNewShareLink("global")}
              className="mt-3 min-h-11 w-full rounded-xl border border-emerald-400/40 px-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/10"
            >
              Copy versioned global sharing link
            </button>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              Articles, clubs and sessions may supply more specific images. The general and /play
              previews have separate controls below. New published URLs reach SSR metadata on the
              next request; WhatsApp or Google may need their own cache refresh.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4">
            <p className="mb-2 text-xs font-semibold text-gold">
              /play effective visitor preview · {playWide.width}×{playWide.height}
            </p>
            <img
              src={playWide.url}
              alt="Current /play link-sharing image"
              className={`rounded-lg border border-border/60 ${playWide.height > playWide.width ? "mx-auto max-h-72 w-auto max-w-full object-contain" : "aspect-[40/21] w-full object-contain"}`}
              loading="lazy"
            />
            <a
              href={playWide.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center break-all text-xs text-emerald-300 underline"
            >
              Open /play effective image
            </a>
            <button
              type="button"
              onClick={() => void copyNewShareLink("play")}
              className="mt-3 min-h-11 w-full rounded-xl border border-emerald-400/40 px-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/10"
            >
              Copy versioned /play sharing link
            </button>
            <p className="text-[11px] text-muted-foreground">
              Actual crawler aspect ratio is chosen by the sharing service.
            </p>
          </div>
          {servedSlots.map(({ slot, label }) => {
            const asset = published.social[slot];
            return (
              <div
                key={slot}
                className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4"
              >
                <p className="mb-2 text-xs font-semibold text-gold">{label}</p>
                {asset ? (
                  <>
                    <img
                      src={asset.url}
                      alt={label}
                      className="max-h-48 w-full rounded-lg border border-border/60 object-contain"
                      loading="lazy"
                    />
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-11 items-center break-all text-xs text-emerald-300 underline"
                    >
                      Open visitor asset
                    </a>
                    <p className="text-[11px] text-muted-foreground">
                      {/^[a-f0-9]{16}$/i.test(asset.version)
                        ? "Published upload"
                        : "Built-in fallback"}
                      {" · "}
                      {asset.version}
                    </p>
                  </>
                ) : (
                  <p role="status" className="text-xs text-muted-foreground">
                    No active upload for this format
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section
        aria-label="Public social and search appearance"
        className="space-y-4 rounded-2xl border border-emerald-500/20 bg-card/70 p-5"
      >
        <header className="space-y-2">
          <h2 className="font-display text-xl font-bold text-pearl">Social & search appearance</h2>
          <p className="text-xs leading-6 text-muted-foreground">
            Upload a wide or portrait image for each destination. Publishing one format
            automatically unpublishes the other format for that destination (global or /play),
            without deleting saved files or version history. A portrait image cannot force WhatsApp
            to display a tall card. ILWIR refreshes this admin screen after every publication;
            WhatsApp can continue displaying cached previews of older messages.
          </p>
          <p role="status" className="text-xs text-emerald-200">
            Published metadata:{" "}
            {publishedStatus === "confirmed"
              ? "latest server record checked"
              : publishedStatus === "checking"
                ? "checking public record…"
                : "using safe fallback"}
          </p>
        </header>
        <div className="grid gap-4 md:grid-cols-2">
          <BrandingSocialUploadCard
            slot="global_wide"
            published={published}
            onPublished={afterPublished}
          />
          <BrandingSocialUploadCard
            slot="global_portrait"
            published={published}
            onPublished={afterPublished}
          />
          <BrandingSocialUploadCard
            slot="play_wide"
            published={published}
            onPublished={afterPublished}
          />
          <BrandingSocialUploadCard
            slot="play_portrait"
            published={published}
            onPublished={afterPublished}
          />
        </div>
        <p className="text-xs leading-6 text-muted-foreground">
          The current /play wide preview is separate from the global image:
          <a
            href={playWide.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 break-all text-emerald-300 underline underline-offset-2"
          >
            open /play OG asset
          </a>
          . Always check the actual{" "}
          <a
            className="text-emerald-300 underline"
            target="_blank"
            rel="noopener noreferrer"
            href="/play"
          >
            /play page
          </a>{" "}
          after publication.
        </p>
      </section>

      <section
        aria-label="Branding version history and rollback"
        className="space-y-4 rounded-2xl border border-border bg-card/70 p-5"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-pearl">
            Published versions and rollback
          </h2>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">
            Earlier files are kept so an authorized admin can restore a version if an upload looks
            wrong. Restoration is recorded as another database publication state, not a rewrite of
            the old image file.
          </p>
        </div>
        {!historyAvailable && (
          <p role="status" className="text-xs text-amber-200">
            Version history is unavailable until the secure publication migration is installed.
            Current public images above are still shown from the safe published fallback.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-bold text-gold">Icon history</h3>
            <div className="space-y-2">
              {iconHistory.length === 0 && (
                <p className="text-xs text-muted-foreground">No prior icon uploads.</p>
              )}
              {iconHistory.map((row) => (
                <div
                  key={row.id}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/60 p-3"
                >
                  <span className="min-w-0 truncate font-mono text-xs text-foreground/70">
                    {row.version_hash}
                  </span>
                  {row.active ? (
                    <span className="text-xs text-emerald-300">Live</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void restoreAsset("icon", row)}
                      disabled={!!restoring || busy}
                      className="min-h-11 shrink-0 rounded-lg border border-gold/40 px-3 text-xs font-bold text-gold hover:bg-gold/10 disabled:opacity-40"
                    >
                      {restoring === row.id ? "Restoring…" : "Restore"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold text-gold">Social image history</h3>
            <div className="space-y-2">
              {socialHistory.length === 0 && (
                <p className="text-xs text-muted-foreground">No previous social image uploads.</p>
              )}
              {socialHistory.map((row) => (
                <div
                  key={row.id}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/60 p-3"
                >
                  <span className="min-w-0 truncate text-xs text-foreground/70">
                    <strong>{row.slot.replace("_", " ")}</strong> · {row.version_hash}
                  </span>
                  {row.active ? (
                    <span className="text-xs text-emerald-300">Live</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void restoreAsset("social", row)}
                      disabled={!!restoring || busy}
                      className="min-h-11 shrink-0 rounded-lg border border-gold/40 px-3 text-xs font-bold text-gold hover:bg-gold/10 disabled:opacity-40"
                    >
                      {restoring === row.id ? "Restoring…" : "Restore"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-500/15 bg-card p-6">
        <div className="flex flex-wrap items-center gap-4">
          <label
            className={`relative grid cursor-pointer place-items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
              busy
                ? "border-emerald-500/20 bg-emerald-500/5 text-muted-foreground"
                : "border-emerald-400/30 bg-emerald-500/5 text-foreground hover:border-emerald-400/60 hover:bg-emerald-500/10"
            }`}
          >
            <Upload className="h-6 w-6" />
            <span className="text-sm font-semibold">
              {busy ? "Processing…" : "Upload master icon"}
            </span>
            <span className="text-[11px] text-muted-foreground">PNG · 512×512 or larger</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png"
              disabled={busy}
              className="absolute inset-0 cursor-pointer opacity-0"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
          </label>

          {busy && (
            <div className="flex items-center gap-2 text-sm text-foreground/70">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{progress}</span>
            </div>
          )}
          {!busy && active && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground/80">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              <span>
                Active version <code className="font-mono text-xs">{active.version_hash}</code>
              </span>
              <button
                type="button"
                onClick={() => void clearActiveIcon()}
                disabled={clearingIcon || !!restoring}
                className="min-h-11 rounded-xl border border-rose-400/40 px-3 text-sm font-semibold text-rose-200 hover:bg-rose-400/10 disabled:opacity-40"
              >
                {clearingIcon ? "Unpublishing…" : "Delete / unpublish master icon"}
              </button>
            </div>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-display text-lg font-bold text-foreground">Live preview</h2>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : !active ? (
          <p className="text-sm text-muted-foreground">
            No active icon in the branding upload ledger yet. The actual deployed app icon and
            default share image are previewed above; they are not missing.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <PreviewFrame title="iPhone home screen" icon={Smartphone}>
              <DeviceMock
                kind="ios"
                iconUrl={publicUrl(
                  active.generated_paths["apple-touch-180.png"] ??
                    active.generated_paths["icon-512.png"],
                )}
              />
            </PreviewFrame>
            <PreviewFrame title="Android home screen" icon={Smartphone}>
              <DeviceMock
                kind="android"
                iconUrl={publicUrl(
                  active.generated_paths["android-192.png"] ??
                    active.generated_paths["icon-512.png"],
                )}
              />
            </PreviewFrame>
            <PreviewFrame title="Browser tab" icon={Globe}>
              <BrowserMock
                iconUrl={publicUrl(
                  active.generated_paths["favicon-32.png"] ??
                    active.generated_paths["icon-192.png"],
                )}
              />
            </PreviewFrame>
          </div>
        )}
      </section>

      {active && (
        <section>
          <h2 className="mb-3 font-display text-lg font-bold text-foreground">Generated set</h2>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {ICON_SET.map((spec) => {
              const path = active.generated_paths[spec.filename];
              if (!path) return null;
              return (
                <div
                  key={spec.key}
                  className="rounded-xl border border-emerald-500/10 bg-background p-3 text-center"
                >
                  <div className="mx-auto grid h-14 w-14 place-items-center overflow-hidden rounded-lg bg-background">
                    <img
                      src={publicUrl(path)}
                      alt={spec.filename}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-2 truncate text-[10px] uppercase tracking-wider text-muted-foreground">
                    {spec.size}×{spec.size}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">{spec.purpose}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function PreviewFrame({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof ImageIcon;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-emerald-500/15 bg-card p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {title}
      </div>
      {children}
    </div>
  );
}

function DeviceMock({ kind, iconUrl }: { kind: "ios" | "android"; iconUrl: string }) {
  const radius = kind === "ios" ? "rounded-[22%]" : "rounded-full";
  return (
    <div className="aspect-[9/16] overflow-hidden rounded-2xl bg-gradient-to-b from-slate-800 to-slate-900 p-4">
      <div className="grid grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="aspect-square rounded-lg bg-white/10"
            style={{ opacity: 0.3 + (i % 3) * 0.15 }}
          />
        ))}
        <div className="relative">
          <img
            src={iconUrl}
            alt="App icon preview"
            className={`aspect-square h-full w-full object-cover shadow-lg ring-1 ring-white/10 ${radius}`}
          />
          <p className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[8px] text-white/80">
            ILWIR
          </p>
        </div>
      </div>
    </div>
  );
}

function BrowserMock({ iconUrl }: { iconUrl: string }) {
  return (
    <div className="overflow-hidden rounded-lg bg-slate-800">
      <div className="flex items-center gap-1.5 border-b border-slate-700 bg-slate-900 px-3 py-2">
        <span className="h-2 w-2 rounded-full bg-rose-400/70" />
        <span className="h-2 w-2 rounded-full bg-amber-400/70" />
        <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
        <div className="ml-3 flex max-w-[180px] items-center gap-1.5 rounded bg-slate-800 px-2 py-1 text-[10px] text-white/70">
          <img src={iconUrl} alt="" className="h-3 w-3" />
          <span className="truncate">ILWIR Sports</span>
        </div>
      </div>
      <div className="h-24 bg-slate-950" />
    </div>
  );
}
