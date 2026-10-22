/**
 * HonoursCodeOfConductModal — the one-time gate a player passes before their
 * first competitive result is filed (or before joining a competitive division).
 *
 * Deliberately NOT dismissible by backdrop or a close button: agreeing is the
 * only exit that proceeds, and declining cancels the action that opened it. The
 * acceptance record lives in `@/lib/honours-code` (device-local, fails open) so
 * this component stays presentational and testable.
 */
import { ShieldCheck, Clock, Handshake, Users, HeartHandshake, Ban } from "lucide-react";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";
import { acceptHonoursCode } from "@/lib/honours-code";
import { conductCopy, honoursPillars } from "@/lib/honours-pillars";
import { useI18n } from "@/lib/i18n";

const PILLAR_ICONS: Record<string, React.ReactNode> = {
  punctuality: <Clock className="size-4" />,
  sportsmanship: <Handshake className="size-4" />,
  respect: <Users className="size-4" />,
  minors: <HeartHandshake className="size-4" />,
  harassment: <Ban className="size-4" />,
};

export function HonoursCodeOfConductModal({
  open,
  onAgree,
  onDecline,
}: {
  open: boolean;
  /** Called after acceptance is recorded — resume the action that was gated. */
  onAgree: () => void;
  /** Called when the player backs out — cancel the gated action. */
  onDecline: () => void;
}) {
  // 022 / LG / T032 — FR-041: the code reads in the player's language.
  const { t } = useI18n();
  const pillars = honoursPillars(t);
  const copy = conductCopy(t);

  function agree() {
    acceptHonoursCode();
    onAgree();
  }

  return (
    <PremiumSheet
      open={open}
      onClose={onDecline}
      tone="gold"
      dismissOnBackdrop={false}
      hideClose
      eyebrow="ILWIR Honours"
      title={copy.title}
    >
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-mist">
          Honours is a record of how you compete, not just whether you won. Agree once — it applies
          to every league, division and match you play.
        </p>

        {pillars.map((p) => (
          <div key={p.key} className="flex gap-3 rounded-xl border border-border bg-card/60 p-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-gold/15 text-gold">
              {PILLAR_ICONS[p.key]}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-pearl">{p.title}</div>
              <p className="text-xs text-mist">{p.body}</p>
            </div>
          </div>
        ))}

        <button
          onClick={agree}
          className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-active-gold)] bg-gradient-gold/10 py-3 text-sm font-semibold text-pearl glow-gold-md"
        >
          <ShieldCheck className="size-4" />
          {copy.agree}
        </button>
        <button
          onClick={onDecline}
          className="w-full py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist"
        >
          Not now
        </button>
      </div>
    </PremiumSheet>
  );
}
