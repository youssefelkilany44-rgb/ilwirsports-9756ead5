import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, Loader2, CheckCircle2, ImageIcon, Smartphone, Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { generateIconSet, hashBlob, ICON_SET } from "@/lib/icon-resize";

export const Route = createFileRoute("/admin/branding")({
  head: () => ({ meta: [{ title: "App Identity · ILWIR Admin" }] }),
  component: BrandingPage,
});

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
  const [active, setActive] = useState<ActiveAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>("");
  // The deployed PWA manifest is the source of truth for installed icons.
  // Branding storage may have zero active rows even when static icons are live.
  const [currentManifestIcon, setCurrentManifestIcon] = useState("/android-chrome-192x192.png?v=1780500000");
  const [manifestState, setManifestState] = useState<"loading" | "live" | "unavailable">("loading");
  const fileRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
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
      .catch(() => { if (!cancelled) setManifestState("unavailable"); });
    return () => { cancelled = true; };
  }, []);

  const handleUpload = useCallback(
    async (file: File) => {
      try {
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
          .upload(masterPath, file, { upsert: true, contentType: file.type });
        if (masterUp.error) throw masterUp.error;

        const generatedPaths: Record<string, string> = {};
        const total = Object.keys(blobs).length;
        let i = 0;
        for (const [filename, blob] of Object.entries(blobs)) {
          i++;
          setProgress(`Uploading ${filename} (${i}/${total})…`);
          const path = `${basePath}/${filename}`;
          const up = await supabase.storage
            .from("branding")
            .upload(path, blob, { upsert: true, contentType: "image/png" });
          if (up.error) throw up.error;
          generatedPaths[filename] = path;
        }

        setProgress("Saving asset record…");
        // Deactivate previous + insert new active
        const { error: deactErr } = await supabase
          .from("branding_assets")
          .update({ active: false })
          .eq("active", true);
        if (deactErr) throw deactErr;

        const { error: insErr } = await supabase.from("branding_assets").insert({
          version_hash: version,
          master_icon_path: masterPath,
          generated_paths: generatedPaths,
          active: true,
        });
        if (insErr) throw insErr;

        toast.success("Icon assets saved. Verify the public manifest and installed-app icons before considering rollout complete.");
        await loadActive();
      } catch (e: any) {
        console.error(e);
        toast.error(e?.message ?? "Upload failed");
      } finally {
        setBusy(false);
        setProgress("");
        if (fileRef.current) fileRef.current.value = "";
      }
    },
    [loadActive],
  );

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6 pb-24">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
          Branding · App Identity
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-foreground">App Icon</h1>
        <p className="mt-2 max-w-2xl text-sm text-foreground/60">
          Upload one master icon (PNG, ≥512×512). The generated assets are saved in branding storage.
          Installed PWA icons, favicons and login or splash artwork may use separate cached/static files;
          verify those public URLs before treating the new identity as fully published.
        </p>
      </header>

      <section aria-label="Deployed public branding" className="rounded-2xl border border-emerald-500/20 bg-card/70 p-5">
        <h2 className="font-display text-lg font-semibold text-pearl">Currently served to visitors</h2>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          These are public deployed files, not the separate uploaded branding-storage draft.
          Opening the real URL confirms what visitors and link previews receive. Installed PWA
          icons and WhatsApp share previews may stay cached after changes.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4">
            <p className="mb-3 text-xs font-semibold text-gold">PWA icon · manifest 192×192</p>
            <img src={currentManifestIcon} alt="Current public ILWIR SPORTS app icon" className="h-24 w-24 rounded-2xl object-contain ring-1 ring-white/10" />
            <p role="status" className="mt-3 text-[11px] text-muted-foreground">
              {manifestState === "live" ? "Loaded from live manifest" : manifestState === "loading" ? "Checking live manifest…" : "Manifest could not be confirmed; showing last known public path"}
            </p>
            <a href={currentManifestIcon} target="_blank" rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center break-all text-xs text-emerald-300 underline underline-offset-2">
              Open current icon file
            </a>
          </div>
          <div className="min-w-0 rounded-xl border border-border/70 bg-background/70 p-4">
            <p className="mb-3 text-xs font-semibold text-gold">Default WhatsApp / Open Graph image · 1200×630</p>
            <img src="/og-default.jpg?v=3" alt="Default ILWIR SPORTS link-sharing preview graphic"
              className="aspect-[40/21] w-full rounded-lg border border-border/60 object-cover" loading="lazy" />
            <a href="/og-default.jpg?v=3" target="_blank" rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-xs text-emerald-300 underline underline-offset-2">
              Open default OG image file
            </a>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              Individual article, club and session links can override this default with their own image.
              To change the global preview safely, deploy a versioned asset and update the shared OG metadata;
              uploading an icon here does not replace the live OG image.
            </p>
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
              accept="image/png,image/jpeg,image/webp"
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
            <div className="flex items-center gap-2 text-sm text-muted-foreground/80">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              <span>
                Active version <code className="font-mono text-xs">{active.version_hash}</code>
              </span>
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
            No active icon in the branding upload ledger yet. The actual deployed
            app icon and default share image are previewed above; they are not missing.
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
