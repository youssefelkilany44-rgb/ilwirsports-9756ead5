import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { X, QrCode, ChevronRight, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

/**
 * VerificationJourneyStrip — 7-tab pre-verification journey.
 *
 * p8 polish:
 *  - Auto-hides for verified users (handled by `is_verified` check).
 *  - Per-step "Done ✓" badge once the user has visited that tab before
 *    (tracked in localStorage).
 *  - "Dismiss for good" — long-press / second tap on X persists to
 *    `profiles.journey_dismissed_at` so the strip never reappears, even on
 *    a new device.
 */

type Step = {
  step: number;
  last?: boolean;
  titleKey: string;
  cta?: { labelKey: string; to: string };
};

const STEPS: Record<string, Step> = {
  "/": {
    step: 1,
    titleKey: "vj.s1.title",
  },
  "/sessions": {
    step: 2,
    titleKey: "vj.s2.title",
  },
  "/chats": {
    step: 3,
    titleKey: "vj.s3.title",
  },
  "/clubs": {
    step: 4,
    titleKey: "vj.s4.title",
  },
  "/deen": {
    step: 5,
    titleKey: "vj.s5.title",
  },
  "/store": {
    step: 6,
    titleKey: "vj.s6.title",
  },
  "/profile": {
    step: 7,
    last: true,
    titleKey: "vj.s7.title",
    cta: { labelKey: "vj.cta.findSession", to: "/sessions" },
  },
};

const DISMISS_KEY = "ilwir.vjourney.dismissed";
const VISITED_KEY = "ilwir.vjourney.visited";

function readVisited(): Set<number> {
  try {
    const raw = localStorage.getItem(VISITED_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as number[]);
  } catch {
    return new Set();
  }
}

function writeVisited(s: Set<number>) {
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify([...s]));
  } catch {
    /* noop */
  }
}

function resolveStep(pathname: string): Step | null {
  if (STEPS[pathname]) return STEPS[pathname];
  for (const key of Object.keys(STEPS)) {
    if (key !== "/" && pathname.startsWith(key)) return STEPS[key];
  }
  if (pathname === "" || pathname === "/") return STEPS["/"];
  return null;
}

export function VerificationJourneyStrip() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { t } = useI18n();
  const [verified, setVerified] = useState<boolean | null>(null);
  const [persistedDismiss, setPersistedDismiss] = useState<boolean>(false);
  const [sessionDismiss, setSessionDismiss] = useState(false);
  const [visited, setVisited] = useState<Set<number>>(() => new Set());
  const [confirmKill, setConfirmKill] = useState(false);

  useEffect(() => {
    try {
      setSessionDismiss(sessionStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      /* noop */
    }
    setVisited(readVisited());
  }, []);

  useEffect(() => {
    let cancel = false;
    const load = async () => {
      const uid = authBoot.getState().user?.id;
      if (!uid) {
        setVerified(null);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("is_verified, journey_dismissed_at")
        .eq("id", uid)
        .maybeSingle();
      if (cancel) return;
      setVerified(Boolean(data?.is_verified));
      setPersistedDismiss(Boolean(data?.journey_dismissed_at));
    };
    load();
    const unsub = authBoot.subscribe(load);
    return () => {
      cancel = true;
      unsub();
    };
  }, []);

  const step = useMemo(() => resolveStep(pathname), [pathname]);

  // Mark current step visited so the next time the user lands on it,
  // we can render a subtle "Done" badge.
  useEffect(() => {
    if (!step || verified !== false) return;
    setVisited((prev) => {
      if (prev.has(step.step)) return prev;
      const next = new Set(prev);
      next.add(step.step);
      writeVisited(next);
      return next;
    });
  }, [step, verified]);

  if (verified !== false || persistedDismiss || sessionDismiss || !step) return null;

  const alreadyVisited = visited.has(step.step);

  const softDismiss = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirmKill) {
      try {
        sessionStorage.setItem(DISMISS_KEY, "1");
      } catch {
        /* noop */
      }
      setSessionDismiss(true);
      return;
    }
    // second tap within ~3s → persist forever
    persistDismiss();
  };

  const armKill = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmKill(true);
    window.setTimeout(() => setConfirmKill(false), 3000);
  };

  const persistDismiss = async () => {
    const uid = authBoot.getState().user?.id;
    setPersistedDismiss(true);
    if (!uid) return;
    try {
      await supabase
        .from("profiles")
        .update({ journey_dismissed_at: new Date().toISOString() })
        .eq("id", uid);
    } catch {
      /* noop */
    }
  };

  const Inner = (
    <div className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
      <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${alreadyVisited ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-core" : "border-gold/40 bg-gold/10 text-gold"}`}>
        {alreadyVisited ? (
          <Check className="h-4 w-4" />
        ) : step.step === 7 ? (
          <QrCode className="h-4 w-4" />
        ) : (
          <DiamondIcon className="h-4 w-4" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] ${alreadyVisited ? "text-emerald-core" : "text-gold"}`}>
          {t(step.last ? "vj.eyebrowLast" : "vj.eyebrow", { n: step.step })}
          {alreadyVisited && (
            <span className="rounded-full bg-emerald-core/15 px-1.5 py-0.5 text-[9px] tracking-[0.12em] text-emerald-core">
              {t("vj.done")}
            </span>
          )}
        </p>
        <p className="break-words text-[13px] leading-snug text-pearl">{t(step.titleKey)}</p>
      </div>
      {step.cta && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold px-3 py-1 text-[12px] font-semibold text-onyx">
          {t(step.cta.labelKey)} <ChevronRight className="h-3.5 w-3.5" />
        </span>
      )}
      <button
        type="button"
        onClick={softDismiss}
        onContextMenu={armKill}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          persistDismiss();
        }}
        aria-label={confirmKill ? t("vj.aria.hideForever") : t("vj.aria.dismiss")}
        title={confirmKill ? t("vj.aria.hideForever") : t("vj.title.dismiss")}
        className={cn(
          "tap-44 grid h-7 shrink-0 place-items-center rounded-full px-2 text-mist hover:text-pearl sm:self-center",
          confirmKill && "bg-red-500/20 text-red-300",
        )}
      >
        {confirmKill ? (
          <span className="text-[10px] font-semibold">{t("vj.hideForever")}</span>
        ) : (
          <X className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );

  const wrapperCls = cn(
    "border-b border-gold/15 bg-gradient-to-r from-gold/[0.06] via-transparent to-gold/[0.06]",
  );

  return step.cta ? (
    <Link
      to={step.cta.to}
      search={true}
      params={true}
      className={wrapperCls}
    >
      {Inner}
    </Link>
  ) : (
    <div className={wrapperCls}>{Inner}</div>
  );
}
