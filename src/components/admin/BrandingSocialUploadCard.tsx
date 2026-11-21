import { useRef, useState } from "react";
import { ImageIcon, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { hashBlob } from "@/lib/icon-resize";
import { prepareSocialImage } from "@/lib/social-image-resize";
import { SOCIAL_SIZES, type PublishedBranding, type SocialSlot } from "@/lib/public-branding";

const descriptions: Record<SocialSlot, { title: string; note: string }> = {
  global_wide: {
    title: "Default link preview · 1200×630",
    note: "Used by the home page and general links unless the page has its own image.",
  },
  global_portrait: {
    title: "Additional portrait · 1080×1350 (4:5)",
    note: "4:5 social portrait. Upload keeps the full artwork with dark padding, not a destructive crop. WhatsApp controls card layout.",
  },
  play_wide: {
    title: "/play link preview · 1200×630",
    note: "Only the /play landing page. Independent of the general site image.",
  },
  play_portrait: {
    title: "/play portrait · 1080×1350 (4:5)",
    note: "Preferred 4:5 portrait candidate for /play; WhatsApp may still crop or use a thumbnail. Previously published 9:16 assets stay live until converted.",
  },
};

export function BrandingSocialUploadCard({
  slot,
  published,
  onPublished,
}: {
  slot: SocialSlot;
  published: PublishedBranding;
  onPublished: (expected?: { slot: SocialSlot; version: string }) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { title, note } = descriptions[slot];
  const size = SOCIAL_SIZES[slot];
  const asset = published.social[slot];
  const isUploaded = Boolean(asset && /^[a-f0-9]{16}$/i.test(asset.version));
  const isLegacyPortrait = Boolean(
    slot.endsWith("_portrait") && isUploaded && asset?.width === 1080 && asset?.height === 1920,
  );
  const [clearing, setClearing] = useState(false);

  const clearPublished = async () => {
    if (
      !window.confirm(
        `Unpublish ${title}? The stored file and version history will remain available for restoration.`,
      )
    )
      return;
    setClearing(true);
    try {
      const { error } = await supabase.rpc(
        "clear_branding_social_asset" as never,
        { p_slot: slot } as never,
      );
      if (error) throw error;
      await onPublished();
      toast.success(`${title} unpublished. Its saved version remains restorable.`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Unable to unpublish image.");
    } finally {
      setClearing(false);
    }
  };

  const publish = async (file: File) => {
    setBusy(true);
    let savedToDatabase = false;
    try {
      setProgress("Preparing exact-size preview…");
      const output = await prepareSocialImage(file, slot);
      const version = await hashBlob(output);
      const storagePath = `social/${slot}/${version}.jpg`;
      setProgress("Uploading immutable image…");
      const { error: uploadError } = await supabase.storage
        .from("branding")
        .upload(storagePath, output, {
          upsert: false,
          contentType: "image/jpeg",
          cacheControl: "31536000",
        });
      // Immutable content-addressed path: an identical reupload may already exist.
      // Never overwrite it; publish the verified previously uploaded bytes instead.
      if (uploadError && String(uploadError.statusCode) !== "409") throw uploadError;
      setProgress("Publishing this image slot…");
      // One guarded transaction. Prior active asset stays active on failure.
      const { error: publishError } = await supabase.rpc(
        "publish_branding_social_asset" as never,
        {
          p_slot: slot,
          p_version_hash: version,
          p_storage_path: storagePath,
          p_width: size.width,
          p_height: size.height,
          p_mime_type: "image/jpeg",
        } as never,
      );
      if (publishError) throw publishError;
      savedToDatabase = true;
      setProgress("Confirming fresh public preview…");
      await onPublished({ slot, version });
      toast.success(`${title} published and refreshed in ILWIR. WhatsApp may retain old cards.`);
    } catch (e: unknown) {
      if (savedToDatabase) {
        toast.warning(
          "Upload saved, but live preview confirmation is delayed. This page will refresh automatically.",
        );
      } else {
        toast.error(
          e instanceof Error
            ? e.message
            : "Image publication failed; the current public image was kept.",
        );
      }
    } finally {
      setBusy(false);
      setProgress("");
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const convertLegacy = async () => {
    if (!asset || !isLegacyPortrait || busy || clearing) return;
    if (
      !window.confirm(
        "Convert the existing 1080×1920 portrait to 1080×1350 (4:5)? The full artwork will be fitted on a dark background. The original stays in version history for restoration.",
      )
    )
      return;
    try {
      const response = await fetch(asset.url, { mode: "cors", cache: "no-store" });
      if (!response.ok) throw new Error("Could not retrieve the existing published image.");
      const blob = await response.blob();
      if (blob.type !== "image/jpeg") throw new Error("Existing image must be a JPEG.");
      await publish(new File([blob], `${slot}-legacy.jpg`, { type: "image/jpeg" }));
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Legacy image conversion failed.");
    }
  };

  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border border-border/70 bg-background/70 p-4"
      aria-label={title}
    >
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-gold">{title}</h3>
        <p className="text-xs leading-5 text-muted-foreground">{note}</p>
      </div>
      {asset ? (
        <>
          <img
            src={asset.url}
            alt={title}
            className={`w-full rounded-xl border border-border/60 object-contain ${slot.endsWith("portrait") ? "max-h-64" : "aspect-[40/21]"}`}
            loading="lazy"
          />
          <a
            href={asset.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 max-w-full items-center break-all text-xs text-emerald-300 underline underline-offset-2"
          >
            Open currently published image
          </a>
          <p className="text-[11px] text-muted-foreground">
            {asset.width}×{asset.height} ·{" "}
            {isUploaded
              ? `Published version ${asset.version}`
              : "Built-in fallback · no active upload"}
          </p>
          {isLegacyPortrait && (
            <>
              <p className="text-xs text-amber-200">
                Legacy 9:16 image currently live (1080×1920). New portrait standard is 4:5
                (1080×1350).
              </p>
              <button
                type="button"
                onClick={() => void convertLegacy()}
                disabled={busy || clearing}
                className="min-h-11 w-full rounded-xl border border-amber-300/50 px-3 text-sm font-semibold text-amber-100 hover:bg-amber-300/10 disabled:opacity-40"
              >
                Convert existing image to 4:5 — keep full artwork
              </button>
            </>
          )}
          {isUploaded && (
            <button
              type="button"
              onClick={() => void clearPublished()}
              disabled={busy || clearing}
              className="min-h-11 w-full rounded-xl border border-rose-400/40 px-3 text-sm font-semibold text-rose-200 hover:bg-rose-400/10 disabled:opacity-40"
            >
              {clearing ? "Unpublishing…" : "Delete / unpublish image"}
            </button>
          )}
        </>
      ) : (
        <div className="grid min-h-28 place-items-center rounded-xl border border-dashed border-white/15">
          <ImageIcon className="h-7 w-7 text-white/40" aria-hidden />
          <span className="text-xs text-muted-foreground">No active upload for this format</span>
        </div>
      )}
      <label className="relative inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-center text-sm font-semibold text-emerald-200 hover:bg-emerald-400/20 focus-within:ring-2 focus-within:ring-emerald-300">
        {busy ? (
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
        ) : (
          <Upload aria-hidden className="h-4 w-4" />
        )}
        {busy ? progress : `Upload and publish ${size.width}×${size.height}`}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          aria-label={`Upload ${title}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) void publish(file);
          }}
        />
      </label>
    </section>
  );
}
