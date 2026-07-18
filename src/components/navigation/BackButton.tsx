/**
 * BackButton — universal back affordance with referrer awareness.
 *
 * Resolution order for the destination:
 *   1. router location state.from (planted by the caller via <Link state={{ from }}/>)
 *   2. sessionStorage["ilwir.back.referrer"] (survives one refresh)
 *   3. fallbackTo prop (tab root for this sub-route, never a sibling tab)
 *
 * Visual mirrors src/routes/dm.$userId.tsx header so every sub-route feels identical.
 *
 * NEVER hardcode a tab route in a back link. Use this component instead.
 */
import { useNavigate, useLocation } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

const REFERRER_KEY = "ilwir.back.referrer";

export function useBackNavigation(fallbackTo: string) {
  const navigate = useNavigate();
  const loc = useLocation();
  return () => {
    const stateFrom = (loc.state as { from?: string } | undefined)?.from ?? null;
    let session: string | null = null;
    try {
      session = typeof window !== "undefined" ? window.sessionStorage.getItem(REFERRER_KEY) : null;
    } catch {
      /* ignore */
    }
    const dest = stateFrom || session || fallbackTo;
    try {
      window.sessionStorage.removeItem(REFERRER_KEY);
    } catch {
      /* ignore */
    }
    navigate({
      to: dest as string,
      search: (current: never) => current,
      params: (current: never) => current,
    });
  };
}

/** Plant the current path as the referrer in sessionStorage just before navigating away. */
export function plantBackReferrer(from: string) {
  try {
    window.sessionStorage.setItem(REFERRER_KEY, from);
  } catch {
    /* ignore */
  }
}

export function BackButton({
  fallbackTo,
  label = "Back",
  className = "",
}: {
  fallbackTo: string;
  label?: string;
  className?: string;
}) {
  const goBack = useBackNavigation(fallbackTo);
  return (
    <button
      type="button"
      onClick={goBack}
      aria-label={label}
      className={`-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl ${className}`}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}
