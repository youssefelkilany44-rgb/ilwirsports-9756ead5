import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { X, QrCode, ChevronRight, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { cn } from "@/lib/utils";

/**
 * VerificationJourneyStrip — 7-tab pre-verification journey.
 * Renders a slim, dismissable strip at the top of every tab page for
 * non-verified users. Each tab gets its own step copy; the final step
 * (Profile) points at QR check-in, which auto-verifies and triggers
 * the celebration modal.
 */

type Step = {
  step: number;
  eyebrow: string;
  title: string;
  cta?: { label: string; to: string };
};

const STEPS: Record<string, Step> = {
  "/": {
    step: 1,
    eyebrow: "Step 1 of 7",
    title: "Welcome to ILWIR — earn your blue tick by checking in to a real session.",
  },
  "/sessions": {
    step: 2,
    eyebrow: "Step 2 of 7",
    title: "Pick a session near you and tap Join.",
  },
  "/chats": {
    step: 3,
    eyebrow: "Step 3 of 7",
    title: "Say salaam in the session chat so the host knows you're coming.",
  },
  "/clubs": {
    step: 4,
    eyebrow: "Step 4 of 7",
    title: "Join a club for steady weekly sessions.",
  },
  "/deen": {
    step: 5,
    eyebrow: "Step 5 of 7",
    title: "Stay rooted — set prayer times around your sessions.",
  },
  "/store": {
    step: 6,
    eyebrow: "Step 6 of 7",
    title: "Gear up with what ILWIR players actually use.",
  },
  "/profile": {
    step: 7,
    eyebrow: "Step 7 of 7 · Last step",
    title: "Scan the QR at your session to unlock your blue tick.",
    cta: { label: "Find a session", to: "/sessions" },
  },
};

const DISMISS_KEY = "ilwir.vjourney.dismissed";

function resolveStep(pathname: string): Step | null {
  // exact match first
  if (STEPS[pathname]) return STEPS[pathname];
  // map nested tab paths back to the root tab key
  for (const key of Object.keys(STEPS)) {
    if (key !== "/" && pathname.startsWith(key)) return STEPS[key];
  }
  if (pathname === "" || pathname === "/") return STEPS["/"];
  return null;
}

export function VerificationJourneyStrip() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [verified, setVerified] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === "1");
    } catch { /* noop */ }
  }, []);

  useEffect(() => {
    let cancel = false;
    const load = async () => {
      const uid = authBoot.getState().user?.id;
      if (!uid) { setVerified(null); return; }
      const { data } = await supabase
        .from("profiles")
        .select("is_verified")
        .eq("id", uid)
        .maybeSingle();
      if (!cancel) setVerified(Boolean(data?.is_verified));
    };
    load();
    const unsub = authBoot.subscribe(load);
    return () => { cancel = true; unsub(); };
  }, []);

  const step = useMemo(() => resolveStep(pathname), [pathname]);

  if (verified !== false || dismissed || !step) return null;

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* noop */ }
    setDismissed(true);
  };

  const Inner = (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#1DA1F2]/40 bg-[#1DA1F2]/10 text-[#1DA1F2]">
        {step.step === 7 ? <QrCode className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#1DA1F2]">
          {step.eyebrow}
        </p>
        <p className="truncate text-[13px] text-pearl">{step.title}</p>
      </div>
      {step.cta && (
        <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[#1DA1F2] px-3 py-1 text-[12px] font-semibold text-onyx sm:inline-flex">
          {step.cta.label} <ChevronRight className="h-3.5 w-3.5" />
        </span>
      )}
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismiss(); }}
        aria-label="Dismiss verification journey"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-mist hover:text-pearl"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const wrapperCls = cn(
    "border-b border-[#1DA1F2]/15 bg-gradient-to-r from-[#1DA1F2]/[0.08] via-transparent to-[#1DA1F2]/[0.08]",
  );

  return step.cta ? (
    <Link to={step.cta.to} className={wrapperCls}>{Inner}</Link>
  ) : (
    <div className={wrapperCls}>{Inner}</div>
  );
}
