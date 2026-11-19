/**
 * Spec 023 FR-007 item 7 — one section holding every host-only block on the session page. Renders
 * nothing for players. The blocks inside keep their own host gates; this wrapper only groups them.
 *
 * Spec 023 T14 (FR-015): `shareLineupText` is set only when the lineup is enabled. Then the
 * "Share lineup" button appears here. With the lineup off the section is exactly as before.
 */
import type { ReactNode } from "react";
import { ShareLineupButton } from "@/components/lineup/YoureInSheet";
import { HostRecapEditor } from "@/components/sessions/HostRecapEditor";
import { useI18n } from "@/lib/i18n";

export function HostToolsSection({
  isHost,
  children,
  shareLineupText = null,
  recapSessionId,
  recapEligible = false,
}: {
  isHost: boolean;
  children: ReactNode;
  shareLineupText?: string | null;
  recapSessionId?: string;
  recapEligible?: boolean;
}) {
  const { t } = useI18n();
  if (!isHost) return null;
  return (
    <section
      data-session-section="host-tools"
      aria-label={t("sessions.page.hostTools.label")}
      className="mt-6 space-y-4 px-5"
    >
      {recapEligible && recapSessionId && <HostRecapEditor sessionId={recapSessionId} />}
      {children}
      {shareLineupText !== null && <ShareLineupButton shareText={shareLineupText} />}
    </section>
  );
}
