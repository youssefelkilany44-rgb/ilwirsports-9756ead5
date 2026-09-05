import React, { useState, useEffect } from "react";
import { X, Lock, Upload, Shield, Camera, Check, AlertCircle, Loader2 } from "lucide-react";
import { MediaUploader } from "@/components/MediaUploader";
import type { UploadResult } from "@/hooks/use-media-upload";
import { useUserId } from "@/hooks/use-user-id";
import { updateClub } from "@/lib/clubs.functions";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

export interface ClubEditSheetProps {
  club: {
    id: string;
    name: string;
    slug?: string | null;
    sport_id?: string | null;
    description?: string | null;
    region?: string | null;
    logo_url?: string | null;
    banner_url?: string | null;
    sport?: { id: string; name: string; slug?: string } | null;
  };
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
  initialFocusSection?: "details" | "crest" | "banner";
}

/**
 * S-X27..S-X30: Strava-style Club Edit Sheet.
 * Provides controls for club name, description, region, crest (400x400 1:1), and cover banner (1200x400 3:1).
 * Displays frozen slug indicator (slug is permanent to preserve SEO and deep links).
 * Reuses MediaUploader with bucket="club-media".
 */
export function ClubEditSheet({
  club,
  open,
  onClose,
  onSaved,
  initialFocusSection = "details",
}: ClubEditSheetProps) {
  const { t } = useI18n();
  const uid = useUserId();

  const [name, setName] = useState(club.name ?? "");
  const [description, setDescription] = useState(club.description ?? "");
  const [region, setRegion] = useState(club.region ?? "");
  const [logoUrl, setLogoUrl] = useState<string | null>(club.logo_url ?? null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(club.banner_url ?? null);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(club.name ?? "");
    setDescription(club.description ?? "");
    setRegion(club.region ?? "");
    setLogoUrl(club.logo_url ?? null);
    setBannerUrl(club.banner_url ?? null);
    setErrorMsg(null);
  }, [club, open]);

  if (!open) return null;

  const buildPath = (kind: "crest" | "banner") => (file: File) => {
    const ext = (file.name.split(".").pop() || "png").toLowerCase().slice(0, 5);
    const userPrefix = uid || "anon";
    return `${userPrefix}/clubs/${club.id}/${kind}-${Date.now()}.${ext}`;
  };

  const handleLogoUploaded = (res: UploadResult) => {
    if (res.publicUrl) {
      setLogoUrl(res.publicUrl);
      toast.success("Crest uploaded");
    }
  };

  const handleBannerUploaded = (res: UploadResult) => {
    if (res.publicUrl) {
      setBannerUrl(res.publicUrl);
      toast.success("Cover banner uploaded");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMsg("Club name must be at least 2 characters.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      await updateClub({
        data: {
          clubId: club.id,
          name: trimmedName,
          description: description.trim() || null,
          region: region.trim() || null,
          logo_url: logoUrl,
          banner_url: bannerUrl,
        },
      });

      toast.success("Club updated successfully");
      onSaved?.();
      onClose();
    } catch (err: any) {
      const msg = err?.message || "Failed to update club";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-club-title"
      className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm"
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-6"
        data-testid="club-edit-sheet"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <h2 id="edit-club-title" className="font-display text-lg font-bold text-pearl">
              Edit Club
            </h2>
            <p className="text-xs text-mist mt-0.5">
              Update your club profile, crest, and cover banner.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="grid h-8 w-8 place-items-center rounded-full text-mist hover:text-pearl hover:bg-onyx transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-5">
          {/* Cover Banner (Target: 1200x400px (3:1)) */}
          <div
            className="rounded-2xl border border-border bg-card/60 p-4 space-y-3"
            data-testid="edit-cover-section"
          >
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-bold uppercase tracking-[0.18em] text-pearl">
                  Cover Banner
                </label>
                <p className="text-[11px] text-mist mt-0.5">
                  Target size: <span className="font-semibold text-emerald-400">Cover: 1200x400px (3:1)</span>
                </p>
              </div>
              {bannerUrl && (
                <button
                  type="button"
                  onClick={() => setBannerUrl(null)}
                  className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 transition-colors"
                >
                  Remove banner
                </button>
              )}
            </div>

            <div className="relative aspect-[3/1] w-full overflow-hidden rounded-xl border border-border bg-onyx flex items-center justify-center">
              {bannerUrl ? (
                <img
                  src={bannerUrl}
                  alt="Cover preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-mist">
                  <Upload className="h-6 w-6 opacity-60" />
                  <span className="text-[11px]">No cover banner set</span>
                </div>
              )}
            </div>

            <MediaUploader
              bucket="club-media"
              accept="image/png,image/jpeg,image/webp"
              buildPath={buildPath("banner")}
              upsert
              label={bannerUrl ? "Change cover image" : "Upload cover image"}
              onUploaded={handleBannerUploaded}
            />
          </div>

          {/* Club Crest / Logo (Target: 400x400px (1:1)) */}
          <div
            className="rounded-2xl border border-border bg-card/60 p-4 space-y-3"
            data-testid="edit-crest-section"
          >
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-bold uppercase tracking-[0.18em] text-pearl">
                  Club Crest / Logo
                </label>
                <p className="text-[11px] text-mist mt-0.5">
                  Target size: <span className="font-semibold text-emerald-400">Crest: 400x400px (1:1)</span>
                </p>
              </div>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl(null)}
                  className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 transition-colors"
                >
                  Remove crest
                </button>
              )}
            </div>

            <div className="flex items-center gap-4">
              <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-onyx shadow-md">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Crest preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Shield className="h-8 w-8 text-mist" />
                )}
              </div>

              <div className="flex-1">
                <MediaUploader
                  bucket="club-media"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  buildPath={buildPath("crest")}
                  upsert
                  label={logoUrl ? "Change crest" : "Upload crest"}
                  onUploaded={handleLogoUploaded}
                />
              </div>
            </div>
          </div>

          {/* Club Details */}
          <div className="space-y-4">
            {/* Club Name */}
            <div>
              <label htmlFor="club-name" className="block text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
                Club Name <span className="text-emerald-400">*</span>
              </label>
              <input
                id="club-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-pearl focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Frozen Slug (Permanent) */}
            <div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
                  <Lock className="h-3 w-3 text-gold" />
                  <span>Slug (Permanent Identifier)</span>
                </label>
                <span className="text-[10px] text-mist">Frozen for SEO & deep links</span>
              </div>
              <input
                type="text"
                value={club.slug || "—"}
                disabled
                readOnly
                aria-readonly="true"
                className="mt-1.5 w-full rounded-xl border border-border/60 bg-onyx/60 px-3.5 py-2.5 font-mono text-xs text-mist cursor-not-allowed select-all"
              />
            </div>

            {/* Region / Location */}
            <div>
              <label htmlFor="club-region" className="block text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
                Region / Area
              </label>
              <input
                id="club-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                maxLength={80}
                placeholder="e.g. Kuala Lumpur, Bangsar"
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-pearl focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="club-desc" className="block text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
                  Short Description
                </label>
                <span className="text-[10px] text-mist">{description.length}/1000</span>
              </div>
              <textarea
                id="club-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
                rows={3}
                placeholder="Club values, training philosophy, schedule info..."
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-pearl focus:border-emerald-500 focus:outline-none resize-y"
              />
            </div>
          </div>

          {/* Form Actions */}
          <div
            data-testid="club-edit-action-row"
            className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-6 border-t border-border bg-card/95 px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex items-center justify-end gap-3"
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-mist hover:text-pearl transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-emerald px-5 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground hover:opacity-95 transition-opacity disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
