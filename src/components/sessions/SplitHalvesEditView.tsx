import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { SplitHalvesHostSetup } from "@/components/sessions/SplitHalvesHostSetup";
import {
  getHostedSplitHalvesSettings,
  updateHostedSplitHalvesSettings,
} from "@/lib/sessions/split-halves-edit.functions";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";
import { PremiumButton } from "@/components/ui/ilwir";

export function SplitHalvesEditView({
  sessionId,
  sportName,
  onDone,
}: {
  sessionId: string;
  sportName: string | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getHostedSplitHalvesSettings);
  const saveSettings = useServerFn(updateHostedSplitHalvesSettings);
  const settings = useQuery({
    queryKey: ["host-split-halves-settings",sessionId],
    queryFn: () => fetchSettings({data:{session_id:sessionId}}),
    retry: 1,
    // R160: Never escalate Split-Halves read errors into the full Manage Session crash boundary.
    throwOnError: false,
  });
  const [draft,setDraft] = useState<SplitHalvesConfig | null>(null);
  const [baseline,setBaseline] = useState<SplitHalvesConfig | null>(null);
  const [saving,setSaving] = useState(false);
  // PATCH-23: removing the payment QR is refused while paid packages exist, so
  // the destructive decision needs a home next to the thing being destroyed.
  // This is that home: one explicit action, its consequences spelled out, and a
  // second press to confirm.
  const [confirmClear,setConfirmClear] = useState(false);
  // F43: a refused save must say why and stay on screen. The generic toast read
  // as an acknowledgement while nothing was written.
  const [saveError,setSaveError] = useState<string | null>(null);
  useEffect(() => {
    if (settings.data) {
      setDraft(settings.data.config);
      setBaseline(settings.data.config);
    }
  }, [settings.data]);

  if (settings.isPending) return (
    <p role="status" className="p-4 text-sm text-mist">Loading Pay as You Play settings…</p>
  );
  if (settings.isError || !settings.data) return (
    <div className="space-y-3 rounded-2xl border border-amber-500/35 p-4 text-sm text-pearl">
      <p>Could not load the settings. No changes were made.</p>
      <button type="button" onClick={() => void settings.refetch()}
        className="min-h-11 rounded-xl border border-amber-500/50 px-4 text-amber-100">
        Retry
      </button>
    </div>
  );

  const canEditPrices = settings.data.canChangePackages;
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const explain = settings.data.started
    ? "This match has already started or finished. Package changes are locked."
    : settings.data.recurrenceBlocked
      ? "Recurring session packages require series-safe editing, which is not yet available."
      : settings.data.hasHistory
        ? "Players already joined or paid. Prices, mode and number of halves are locked to protect their bookings. You can still edit the minutes note."
        : !settings.data.hostingAvailable
          ? "ILWIR has turned off new Split-Halves hosting. Existing package bookings remain unchanged."
          : "You can edit the mode and prices before anyone joins or pays. Match kickoff/end times do not change.";

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveSettings({data:{session_id:sessionId,config:draft}});
      await Promise.all([
        qc.invalidateQueries({queryKey:["host-split-halves-settings",sessionId]}),
        qc.invalidateQueries({queryKey:["session-split-halves-card-prices",sessionId]}),
        qc.invalidateQueries({queryKey:["session-split-halves-badges",sessionId]}),
        // The session detail page reads the same table under this key and
        // renders the "Pay as you play" package chips from it. Without this
        // the badges keep showing the pre-save state (e.g. RM0.00 tiers)
        // until a full reload after the toggle is saved OFF.
        qc.invalidateQueries({queryKey:["session-split-config",sessionId]}),
        qc.invalidateQueries({queryKey:["session",sessionId]}),
        qc.invalidateQueries({queryKey:["sessions"]}),
      ]);
      toast.success("Pay as You Play settings saved");
      onDone();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const locked = /LOCKED|STARTED|SERIES_PENDING/i.test(reason);
      // Paid packages are written through a QR attestation: the server decodes
      // the session's own static DuitNow QR and binds the proof to the prices.
      // With no QR it refuses with ATTESTATION_INPUT_INVALID, which the old
      // message filter did not recognise, so the panel showed a generic
      // "review and retry" that read like a save.
      const needsQr = /ATTESTATION|QR|DUITNOW/i.test(reason);
      const message = locked
        ? "Package settings cannot change after a player joins or pays, after kickoff, or in an unsupported recurring series. Nothing was saved."
        : needsQr
          ? "Paid packages need a static DuitNow QR on this session. Add one in the session's Payment QR settings, then save again. Nothing was saved."
          : `The settings were not saved (${reason}). Your current booking is unchanged.`;
      setSaveError(message);
      toast.error("Could not save Split-Halves",{ description: message });
    } finally {
      setSaving(false);
    }
  }

  async function clearPackages() {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveSettings({data:{session_id:sessionId,config:null}});
      await Promise.all([
        qc.invalidateQueries({queryKey:["host-split-halves-settings",sessionId]}),
        qc.invalidateQueries({queryKey:["session-split-halves-card-prices",sessionId]}),
        qc.invalidateQueries({queryKey:["session-split-halves-badges",sessionId]}),
        qc.invalidateQueries({queryKey:["session-split-config",sessionId]}),
        qc.invalidateQueries({queryKey:["session",sessionId]}),
        qc.invalidateQueries({queryKey:["session-manage-extras",sessionId]}),
        qc.invalidateQueries({queryKey:["sessions"]}),
      ]);
      setDraft(null);
      setBaseline(null);
      setConfirmClear(false);
      toast.success("Packages cleared. This session is now free.");
      onDone();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const message = /LOCKED|STARTED|SERIES_PENDING/i.test(reason)
        ? "Packages cannot be cleared after a player joins or pays, after kickoff, or in an unsupported recurring series. Nothing was changed."
        : `The packages were not cleared (${reason}). Nothing was changed.`;
      setSaveError(message);
      toast.error("Could not clear packages",{ description: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4" data-split-halves-editor>
      <p className="rounded-xl border border-white/10 bg-card/60 p-3 text-xs leading-relaxed text-mist">{explain}</p>
      <SplitHalvesHostSetup
        sportName={sportName}
        value={draft}
        onChange={setDraft}
        disabled={settings.data.started}
        priceLocked={!canEditPrices}
      />
      {saveError && (
        <p role="alert" data-split-halves-save-error className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          {saveError}
        </p>
      )}
      {draft && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-relaxed">
          {confirmClear ? (
            <>
              <p className="text-pearl">
                All packages will be removed, the session becomes free, and anyone who joins will not
                be charged.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void clearPackages()}
                  className="min-h-11 rounded-xl bg-destructive px-4 font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Clearing…" : "Yes, clear packages and make this session free"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmClear(false)}
                  className="min-h-11 rounded-xl border border-white/15 px-4 text-pearl disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              disabled={saving || !canEditPrices}
              onClick={() => setConfirmClear(true)}
              className="min-h-11 rounded-xl border border-destructive/40 px-4 font-semibold text-destructive disabled:opacity-50"
            >
              Clear packages and make this session free
            </button>
          )}
        </div>
      )}
      <div className="sticky bottom-0 rounded-xl border-t border-emerald-core/25 bg-background/95 p-3">
        <PremiumButton
          size="lg" variant="primary" className="w-full"
          disabled={!dirty || saving}
          loading={saving}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : dirty ? "Save package settings" : "No changes"}
        </PremiumButton>
      </div>
    </div>
  );
}
