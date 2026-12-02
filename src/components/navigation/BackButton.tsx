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

export function isSafeInternalPath(path: string | null | undefined): boolean {
  if (!path || typeof path !== "string") return false;
  // Must start with single / and not protocol-relative // or backslash or external scheme
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("://") || path.includes("\\")) return false;
  return true;
}

export function parsePathDestination(dest: string): {
  pathname: string;
  search?: Record<string, string>;
  hash?: string;
} {
  const hashIdx = dest.indexOf("#");
  const hash = hashIdx !== -1 ? dest.slice(hashIdx + 1) : undefined;
  const withoutHash = hashIdx !== -1 ? dest.slice(0, hashIdx) : dest;

  const qIdx = withoutHash.indexOf("?");
  const pathname = qIdx !== -1 ? withoutHash.slice(0, qIdx) : withoutHash;
  const searchStr = qIdx !== -1 ? withoutHash.slice(qIdx + 1) : "";

  let search: Record<string, string> | undefined;
  if (searchStr) {
    const params = new URLSearchParams(searchStr);
    const entries: Record<string, string> = {};
    params.forEach((val, key) => {
      entries[key] = val;
    });
    if (Object.keys(entries).length > 0) {
      search = entries;
    }
  }

  return { pathname, search, hash };
}

export function useBackNavigation(fallbackTo: string) {
  const navigate = useNavigate();
  const loc = useLocation();
  return () => {
    const currentPath = (loc as any)?.pathname ?? "";
    const stateFrom = (loc.state as { from?: string } | undefined)?.from ?? null;
    let session: string | null = null;
    try {
      session = typeof window !== "undefined" ? window.sessionStorage.getItem(REFERRER_KEY) : null;
    } catch {
      /* ignore */
    }

    try {
      window.sessionStorage.removeItem(REFERRER_KEY);
    } catch {
      /* ignore */
    }

    // Determine candidate in resolution priority
    let candidate = stateFrom || session || fallbackTo;

    // Safety validation: reject external or invalid paths
    if (!isSafeInternalPath(candidate)) {
      candidate = fallbackTo;
    }
    if (!isSafeInternalPath(candidate)) {
      candidate = "/";
    }

    // Loop prevention: if target matches current pathname, reject candidate and fall back
    const candidatePath = candidate.split("?")[0].split("#")[0];
    if (candidatePath === currentPath) {
      if (isSafeInternalPath(fallbackTo) && fallbackTo.split("?")[0].split("#")[0] !== currentPath) {
        candidate = fallbackTo;
      } else {
        candidate = "/";
      }
    }

    const { pathname, search, hash } = parsePathDestination(candidate);
    navigate({
      to: pathname as any,
      search: search ? (current: any) => ({ ...(current || {}), ...search }) : ((current: never) => current),
      params: (current: never) => current,
      hash,
    } as any);
  };
}

/** Plant the current path as the referrer in sessionStorage just before navigating away. */
export function plantBackReferrer(from: string) {
  if (!isSafeInternalPath(from)) return;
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
      className={`-ms-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-mist hover:text-pearl ${className}`}
    >
      <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
    </button>
  );
}
