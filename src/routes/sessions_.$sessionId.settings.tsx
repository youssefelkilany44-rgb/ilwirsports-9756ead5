/**
 * Host-only Settings edit screen. Loads the existing session's sport_settings
 * and lets the host update them with the same SportSettingsPanel used during
 * creation. Server fn validates + sanitizes before saving.
 */
import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { SportSettingsPanel } from "@/components/sessions/SportSettingsPanel";
import { CoHostSection } from "@/components/sessions/CoHostSection";
import { PremiumButton } from "@/components/ui/ilwir";
import { StickyActionBar } from "@/components/layout/StickyActionBar";
import {
  getDefaultSportSettings,
  isSportSettingsValid,
  sanitizeSportSettings,
  validateSportSettings,
  type SportSettingsValue,
} from "@/lib/sport-settings";
import { updateSessionSportSettings } from "@/lib/sessions.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { HostSurfaceGuideSlot } from "@/components/host/HostSurfaceGuideSlot";

export const Route = createFileRoute("/sessions_/$sessionId/settings")({
  beforeLoad: async ({ params }) => {
    await requireAuthClient();
    const uid = getClientUserId();
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", params.sessionId)
      .maybeSingle();
    if (!session || session.host_id !== uid) {
      throw redirect({ to: "/sessions/$sessionId", params });
    }
  },
  head: () => ({ meta: [{ title: "Session settings — ILWIR" }] }),
  component: SessionSettingsEdit,
});

function SessionSettingsEdit() {
  const { sessionId } = Route.useParams();
  const navigate = useNavigate();
  const update = useServerFn(updateSessionSportSettings);
  const [value, setValue] = useState<SportSettingsValue>({});
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["session-settings", sessionId],
    queryFn: async () => {
      const { data: row, error } = await supabase
        .from("sessions")
        .select("id, title, sport_id, sport_settings, sports(name)")
        .eq("id", sessionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return row;
    },
  });

  const sportName: string | null = (data as any)?.sports?.name ?? null;

  useEffect(() => {
    if (!data) return;
    const existing = (data as any).sport_settings ?? {};
    const sanitized = sanitizeSportSettings(sportName, existing);
    setValue(Object.keys(sanitized).length ? sanitized : getDefaultSportSettings(sportName));
  }, [data, sportName]);

  async function onSave() {
    const errors = validateSportSettings(sportName, value);
    if (Object.keys(errors).length) {
      return toast.error(Object.values(errors)[0]!);
    }
    setSaving(true);
    try {
      await update({ data: { id: sessionId, sport_settings: value } });
      toast.success("Settings updated");
      navigate({ to: "/sessions/$sessionId", params: { sessionId } });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+6rem)]">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border/60 bg-background/80 px-5 py-3 backdrop-blur-xl">
        <BackButton fallbackTo={`/sessions/${sessionId}/host`} />
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Edit settings
          </p>
          <h1 className="truncate font-display text-lg font-bold text-pearl">
            {(data as any)?.title ?? "Session"}
          </h1>
        </div>
      </header>

      <HostSurfaceGuideSlot routePattern="/sessions/$sessionId/settings" />

      <main className="relative z-10 px-5 pt-5">
        {isLoading ? (
          <div className="flex h-40 items-center justify-center text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : !sportName ? (
          <p className="rounded-2xl border border-border bg-card p-4 text-[12px] text-mist">
            This session has no sport assigned, so there are no sport-specific settings to edit.
          </p>
        ) : (
          <SportSettingsPanel sportName={sportName} value={value} onChange={setValue} />
        )}
        {/* Mounted outside the sport branch so co-host management works for sessions with no sport. */}
        <CoHostSection sessionId={sessionId} isHost />
      </main>

      {sportName && (
        <StickyActionBar>
          <PremiumButton
            variant="primary"
            size="lg"
            loading={saving}
            disabled={!isSportSettingsValid(sportName, value)}
            onClick={onSave}
            className="flex-1"
          >
            <Save className="h-4 w-4" /> Save settings
          </PremiumButton>
        </StickyActionBar>
      )}
    </div>
  );
}
