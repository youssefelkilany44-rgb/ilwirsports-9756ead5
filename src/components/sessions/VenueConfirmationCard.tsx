/**
 * VenueConfirmationCard — shared Create/Manage venue confirmation surface.
 *
 * BATCH 1B-B2 · Slice 3.
 *
 * Reads state from `venue-model.ts` (single source of truth):
 *   • deriveVenueSelectionState — truthful chip (Draft/Saved/Unsaved/…)
 *   • getVenueLocationReadiness — Directions/copy eligibility
 *   • getVenueDirectionsLink   — external Directions handoff
 *
 * No local URL construction. No decorative "Ready/Smart/Perfect" labels.
 * No fabricated coordinates or place identity.
 * Purely presentational — parent owns Save/Back handlers.
 */
import { Copy, MapPin, Navigation } from "lucide-react";
import { toast } from "sonner";
import {
  deriveVenueSelectionState,
  getVenueDirectionsLink,
  getVenueLocationReadiness,
  VENUE_DIRECTIONS_UNAVAILABLE_COPY,
  type VenueDraft,
  type VenueDraftSnapshot,
  type VenueSelectionState,
} from "@/lib/venue-model";

const STATE_COPY: Record<VenueSelectionState, { label: string; tone: string }> = {
  empty: { label: "No venue selected", tone: "border-white/10 bg-white/[0.04] text-mist" },
  draft_selection: {
    label: "Draft selection",
    tone: "border-amber-300/40 bg-amber-300/10 text-amber-100",
  },
  saved_venue: {
    label: "Saved venue",
    tone: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow",
  },
  unsaved_venue_change: {
    label: "Unsaved venue change",
    tone: "border-amber-400/50 bg-amber-400/10 text-amber-100",
  },
  location_not_confirmed: {
    label: "Venue location not confirmed",
    tone: "border-rose-400/40 bg-rose-400/10 text-rose-100",
  },
};

export function VenueConfirmationCard({
  draft,
  persisted,
  onConfirm,
  onBack,
  saving = false,
  confirmLabel,
}: {
  draft: VenueDraft;
  /** Baseline snapshot of the last server-persisted venue (or null when creating). */
  persisted: VenueDraftSnapshot | null;
  onConfirm?: () => void;
  onBack?: () => void;
  saving?: boolean;
  /** Override the primary CTA label (Create Session vs Manage Session). */
  confirmLabel?: string;
}) {
  const state = deriveVenueSelectionState(draft, persisted);
  const readiness = getVenueLocationReadiness(draft);
  const directions = getVenueDirectionsLink(draft);
  const stateCopy = STATE_COPY[state];

  const showDirty = state === "draft_selection" || state === "unsaved_venue_change";
  const primaryLabel = confirmLabel ?? (persisted ? "Save venue" : "Confirm venue");

  async function copyAddress() {
    if (!draft.formattedAddress) return;
    try {
      await navigator.clipboard.writeText(draft.formattedAddress);
      toast.success("Address copied.");
    } catch {
      toast.error("Couldn't copy address.");
    }
  }

  if (state === "empty") {
    return (
      <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.03] p-4 text-center text-[12px] text-mist">
        Search a venue or drop a pin to continue.
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 shadow-[0_18px_50px_-30px_rgba(16,185,129,0.35)]">
      {/* State chip */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] ${stateCopy.tone}`}
        >
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
          {stateCopy.label}
        </span>
        {draft.indoor != null && (
          <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
            {draft.indoor ? "Indoor" : "Outdoor"}
          </span>
        )}
      </div>

      {/* Venue identity */}
      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-emerald-glow">
          <MapPin className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold text-pearl">
            {draft.name ?? "Custom venue"}
          </p>
          {draft.formattedAddress ? (
            <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-mist">
              {draft.formattedAddress}
            </p>
          ) : (
            <p className="mt-0.5 text-[12px] italic text-mist">
              Custom venue address not provided.
            </p>
          )}
        </div>
      </div>

      {/* Readiness helper text */}
      {readiness !== "confirmed_coordinates" && (
        <p className="mt-3 text-[11px] leading-snug text-mist/80">
          {readiness === "no_location"
            ? VENUE_DIRECTIONS_UNAVAILABLE_COPY
            : "Directions become available after a map location is confirmed."}
        </p>
      )}
      {showDirty && (
        <p className="mt-2 text-[11px] font-medium text-amber-200">
          {persisted
            ? "Unsaved venue change — Save venue to persist."
            : "Selected venue — saved with the session when you create it."}
        </p>
      )}

      {/* Utility action row */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {directions.available ? (
          <a
            href={directions.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open directions to ${draft.name ?? "venue"} in Google Maps (opens in new tab)`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-3 text-[12px] font-semibold text-emerald-glow transition active:scale-95"
          >
            <Navigation className="h-4 w-4" /> Directions
          </a>
        ) : (
          <span
            aria-disabled="true"
            title={VENUE_DIRECTIONS_UNAVAILABLE_COPY}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[12px] font-medium text-mist"
          >
            <Navigation className="h-4 w-4" /> Directions unavailable
          </span>
        )}
        {draft.formattedAddress && (
          <button
            type="button"
            onClick={copyAddress}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[12px] font-semibold text-pearl transition hover:border-white/25 active:scale-95"
          >
            <Copy className="h-4 w-4" /> Copy address
          </button>
        )}
      </div>

      {/* Primary + Back */}
      {(onConfirm || onBack) && (
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              disabled={saving}
              className="min-h-[44px] rounded-full border border-white/15 bg-white/[0.03] px-4 text-[12px] font-semibold text-pearl transition hover:border-white/25 disabled:opacity-50"
            >
              Back to search
            </button>
          )}
          {onConfirm && (
            <button
              type="button"
              onClick={onConfirm}
              disabled={saving || state === "saved_venue"}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-5 text-[12.5px] font-bold text-black shadow-lg shadow-emerald-core/30 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving…" : primaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
