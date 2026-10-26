/**
 * Spec 023 FR-007 item 7 — one section holding every host-only block on the session page. Renders
 * nothing for players. The blocks inside keep their own host gates; this wrapper only groups them.
 */
import type { ReactNode } from "react";

// T20: move to i18n
const SECTION_LABEL = "Host tools";

export function HostToolsSection({ isHost, children }: { isHost: boolean; children: ReactNode }) {
  if (!isHost) return null;
  return (
    <section
      data-session-section="host-tools"
      aria-label={SECTION_LABEL}
      className="mt-6 space-y-4 px-5"
    >
      {children}
    </section>
  );
}
