/**
 * LeagueQuickGuide — the two tap-to-open sheets the competition spec asks for:
 * "how to report a result" and "how scoring works".
 *
 * The scoring half already existed on the league page and the flex shell, each
 * reading its own config. What was missing everywhere was the reporting half,
 * and both halves were missing from the match page — which is the one screen
 * where a player is actually holding a score and needs to know what happens
 * next. So the two sheets live here once and both pages mount them.
 *
 * Progressive disclosure, as the spec demands: nothing is dumped upfront, the
 * guide opens on a tap.
 *
 * The numbers are never invented. The scoring sheet takes the values a page
 * already holds (league.sport_config) and shows only what it was given; with no
 * config it shows the rules that are fixed by the engine and by the spec — the
 * tie-breaker ladder, the anti-grinding cap, Glicko-1, the playoff seeding —
 * and stays silent about the per-win weighting rather than guessing at it.
 */
import { useState } from "react";
import {
  Info,
  X,
  HelpCircle,
  QrCode,
  ScrollText,
  Scale,
  Timer,
  CalendarClock,
  UserX,
  ShieldCheck,
  Trophy,
} from "lucide-react";

export type QuickGuideTopic = "report" | "scoring";

/**
 * Which ceremony the report guide describes. Flex and team leagues get a
 * result onto the table by genuinely different routes, and a guide that
 * described the wrong one would be worse than no guide at all.
 */
export type QuickGuideVariant = "flex" | "team";

/** The scoring weights a page can hand the guide, as the engine reads them. */
export type QuickGuideScoring = {
  win?: number;
  loss?: number;
  perSet?: number;
  sweep?: number;
  samePairCap?: number;
};

function SheetShell({
  title,
  icon,
  onClose,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[110] bg-black/70 grid place-items-end sm:place-items-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-border bg-card p-5 space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold inline-flex items-center gap-2">
            {icon} {title}
          </h3>
          <button
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="p-1 -mr-1 text-muted-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
        <button
          onClick={onClose}
          className="w-full rounded-full bg-primary text-primary-foreground py-2.5 text-sm font-medium"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/40 pb-2 last:border-b-0 last:pb-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

function Step({
  n,
  icon,
  title,
  body,
}: {
  n: number;
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center gap-1">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
          {n}
        </span>
        {icon}
      </div>
      <div className="min-w-0 pb-1">
        <div className="text-sm font-medium">{title}</div>
        <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">{body}</p>
      </div>
    </div>
  );
}

/* ── How to report a result ─────────────────────────────────────────────── */

/** The flex ceremony: QR-proven co-presence, winner reports, 48 h to answer. */
function FLEX_REPORT_STEPS(isDoubles: boolean, everyone: string) {
  return (
    <>
      <Step
        n={1}
        icon={<CalendarClock className="size-4 text-muted-foreground/40" />}
        title="Book any court you like"
        body="The venue is your choice, not ours. The match is created as a session with its own QR code."
      />
      <Step
        n={2}
        icon={<QrCode className="size-4 text-primary" />}
        title={`${everyone.charAt(0).toUpperCase()}${everyone.slice(1)} scan that match QR when you meet`}
        body="That is what proves who was there and when. A match without complete QR attendance cannot be reported — it is a hard rule, not a warning."
      />
      <Step
        n={3}
        icon={<ScrollText className="size-4 text-muted-foreground/40" />}
        title="The winner reports the result"
        body="Sets and games, exactly as played. The report is stored with both QR timestamps attached."
      />
      <Step
        n={4}
        icon={<Timer className="size-4 text-amber-400" />}
        title="The opponent confirms or disputes within 48 hours"
        body="Silence is not an objection — but it is not agreement either, which is what the next step is for."
      />
      <Step
        n={5}
        icon={<ShieldCheck className="size-4 text-emerald-400" />}
        title="No response in 48 hours and it auto-confirms"
        body="The standings move on their own, and the result is marked auto-confirmed so nobody later thinks it was signed off."
      />
      <Step
        n={6}
        icon={<Scale className="size-4 text-muted-foreground/40" />}
        title="A dispute goes to the organizer"
        body="Your submission and theirs are shown side by side. The organizer decides — you do not argue it out in the app."
      />
    </>
  );
}

/** The team ceremony: the organizer owns the sheet, both captains sign it. */
const TEAM_REPORT_STEPS = (
  <>
    <Step
      n={1}
      icon={<ScrollText className="size-4 text-muted-foreground/40" />}
      title="The organizer enters the result"
      body="Scores, scorers and events go into the fixture. Nothing is visible to the table yet."
    />
    <Step
      n={2}
      icon={<ScrollText className="size-4 text-primary" />}
      title="The organizer submits the score sheet for signature"
      body="Once a captain has signed, the events underneath them freeze — a signature over numbers that can still change would be worth nothing."
    />
    <Step
      n={3}
      icon={<ShieldCheck className="size-4 text-emerald-400" />}
      title="Both captains sign"
      body="Only when both have signed is the sheet confirmed. One signature is not agreement."
    />
    <Step
      n={4}
      icon={<Scale className="size-4 text-amber-400" />}
      title="A captain who disagrees objects before signing"
      body="That opens a dispute. Once both captains have signed, the sheet is closed to objections."
    />
    <Step
      n={5}
      icon={<CalendarClock className="size-4 text-muted-foreground/40" />}
      title="The organizer resolves it"
      body="Reopening clears both signatures so the sheet can be corrected and sent out again."
    />
    <Step
      n={6}
      icon={<Trophy className="size-4 text-muted-foreground/40" />}
      title="Only a signed-off fixture counts"
      body="A result nobody signed does not move the table. If a sheet sits unsigned past the window, the organizer can settle it — and that run is recorded."
    />
  </>
);

function ReportSheet({
  variant,
  isDoubles,
  onClose,
}: {
  variant: QuickGuideVariant;
  isDoubles: boolean;
  onClose: () => void;
}) {
  const everyone = isDoubles ? "all four of you" : "both of you";
  const steps =
    variant === "team" ? TEAM_REPORT_STEPS : FLEX_REPORT_STEPS(isDoubles, everyone);
  return (
    <SheetShell
      title="How to report a result"
      icon={<ScrollText className="size-4 text-primary" />}
      onClose={onClose}
    >
      <p className="text-xs text-muted-foreground leading-relaxed">
        A result is only as good as the evidence behind it. This is the whole ceremony, start to
        finish.
      </p>

      <div className="space-y-3">{steps}</div>

      <div className="rounded-xl border border-border bg-card/40 p-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
        <div className="flex gap-2">
          <CalendarClock className="size-4 shrink-0 text-primary mt-0.5" />
          <span>
            <span className="font-semibold text-foreground">Can't make the time?</span> Propose a new
            one. When your opponent proposes the same time back, the match moves. Two reschedules
            per match, and the old time is kept in the history rather than overwritten.
          </span>
        </div>
        <div className="flex gap-2">
          <UserX className="size-4 shrink-0 text-primary mt-0.5" />
          <span>
            <span className="font-semibold text-foreground">They never showed?</span> The side that
            scanned can record a walkover in its own favour. The opponent has 48 hours to dispute it
            — the same clock as an ordinary score.
          </span>
        </div>
        <div className="flex gap-2">
          <ShieldCheck className="size-4 shrink-0 text-primary mt-0.5" />
          <span>
            <span className="font-semibold text-foreground">Before you play:</span> registration
            includes the Honours Code of Conduct — an "I commit" gate, once per season.
          </span>
        </div>
      </div>
    </SheetShell>
  );
}

/* ── How scoring works ──────────────────────────────────────────────────── */

function ScoringSheet({
  scoring,
  isDoubles,
  onClose,
}: {
  scoring?: QuickGuideScoring;
  isDoubles: boolean;
  onClose: () => void;
}) {
  const cap = scoring?.samePairCap ?? (isDoubles ? 4 : 2);
  return (
    <SheetShell
      title="How scoring works"
      icon={<Info className="size-4 text-primary" />}
      onClose={onClose}
    >
      <p className="text-xs text-muted-foreground leading-relaxed">
        Standings update on their own as results are confirmed.
      </p>

      {scoring && (
        <div className="space-y-2 text-sm">
          {typeof scoring.win === "number" && (
            <Row label="Win">
              {scoring.win} {scoring.win === 1 ? "Honour" : "Honours"}
            </Row>
          )}
          {typeof scoring.loss === "number" && (
            <Row label="Loss">
              {scoring.loss} {scoring.loss === 1 ? "Honour" : "Honours"}
            </Row>
          )}
          {typeof scoring.perSet === "number" && (
            <Row label="Per set won">+{scoring.perSet}</Row>
          )}
          {typeof scoring.sweep === "number" && (
            <Row label="Clean sweep">+{scoring.sweep}</Row>
          )}
        </div>
      )}

      <div className="space-y-2 text-sm">
        <Row label="Same opponent">
          Max {cap} {isDoubles ? "per pair" : "per opponent"} per season
        </Row>
        <Row label="Divisions">You play your own division only</Row>
        <Row label="Rating">Glicko-1, per sport, after every confirmed match</Row>
      </div>

      <div className="rounded-xl border border-emerald-glow/30 bg-emerald-glow/[0.05] p-3 text-xs leading-relaxed text-muted-foreground">
        <span className="text-emerald-glow font-semibold">Tie-breakers:</span> Honours → set
        difference → sets won. Your rating is a separate skill signal and never moves the table.
      </div>

      <div className="flex gap-2 rounded-xl border border-border bg-card/40 p-3 text-xs leading-relaxed text-muted-foreground">
        <Trophy className="size-4 shrink-0 text-primary mt-0.5" />
        <span>
          <span className="font-semibold text-foreground">Season end:</span> the top players in each
          division seed a knockout playoff. Champion, runner-up and third place go on the Honours
          Board.
        </span>
      </div>
    </SheetShell>
  );
}

/* ── Public surface ─────────────────────────────────────────────────────── */

export function LeagueQuickGuide({
  topic,
  variant = "flex",
  open,
  onOpenChange,
  isDoubles = false,
  scoring,
}: {
  topic: QuickGuideTopic;
  variant?: QuickGuideVariant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDoubles?: boolean;
  scoring?: QuickGuideScoring;
}) {
  if (!open) return null;
  if (topic === "report") {
    return (
      <ReportSheet
        variant={variant}
        isDoubles={isDoubles}
        onClose={() => onOpenChange(false)}
      />
    );
  }
  return (
    <ScoringSheet
      scoring={scoring}
      isDoubles={isDoubles}
      onClose={() => onOpenChange(false)}
    />
  );
}

/**
 * The tap. Owns which sheet is open, so a page mounts one component and gets
 * both guides without tracking any state of its own.
 */
export function QuickGuideButton({
  label = "Quick Guide",
  topic,
  variant = "flex",
  isDoubles = false,
  scoring,
  className = "",
}: {
  label?: string;
  topic: QuickGuideTopic;
  variant?: QuickGuideVariant;
  isDoubles?: boolean;
  scoring?: QuickGuideScoring;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 text-[11px] text-primary ${className}`}
      >
        <HelpCircle className="size-3" aria-hidden /> {label}
      </button>
      <LeagueQuickGuide
        topic={topic}
        variant={variant}
        open={open}
        onOpenChange={setOpen}
        isDoubles={isDoubles}
        scoring={scoring}
      />
    </>
  );
}
