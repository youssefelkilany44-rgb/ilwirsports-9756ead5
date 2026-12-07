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
      toast.error("Could not save Split-Halves",{
        description: locked
          ? "Package settings cannot change after a player joins or pays, after kickoff, or in an unsupported recurring series."
          : /QR|DUITNOW/i.test(reason)
            ? "Upload a reusable static DuitNow QR in the session's Payment QR settings first."
            : "Please review the settings and retry. Your current booking is unchanged.",
      });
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
