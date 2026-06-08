/**
 * AuthBootGate — consistent loading/error gate for protected shells.
 *
 * Wrap admin / onboarding / any post-auth shell with this so the inner
 * UI never paints until `authBoot.ready()` has resolved. While we wait
 * we render a calm full-page loader; if auth boot fails we surface a
 * clear error with a retry. Server-side route guards still own the
 * redirect — this only prevents the client UI from flashing protected
 * chrome before the session snapshot is restored.
 */
import { useEffect, useState, type ReactNode } from "react";
import { authBoot, type AuthBootState } from "@/lib/auth-boot";
import {
  AUTH_BOOT_RETRY_EVENT,
  AuthBootRetryDetailSchema,
  type AuthBootRetryDetail,
} from "@/lib/auth-boot-telemetry";
import { FullPageLoader } from "@/components/ui/loading";

type Props = {
  children: ReactNode;
  /** Optional label shown beneath the spinner ("Loading admin…"). */
  label?: string;
};

/**
 * E2E failure-injection seam.
 *
 * Tests can flip authBoot into a failed state two ways:
 *   1. URL param  → `?e2e_auth_boot=fail`
 *   2. Window flag → `window.__ilwirAuthBootFail = true`
 *
 * After the user clicks "Try again" the seam is consumed (cleared) so the
 * retry can complete and render the real protected UI. Production code
 * paths are untouched — the check is a cheap string compare gated to
 * `typeof window`.
 */
function readFailureSeam(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if ((window as any).__ilwirAuthBootFail === true) return true;
    const params = new URLSearchParams(window.location.search);
    return params.get("e2e_auth_boot") === "fail";
  } catch {
    return false;
  }
}

function clearFailureSeam() {
  if (typeof window === "undefined") return;
  try {
    (window as any).__ilwirAuthBootFail = false;
    const url = new URL(window.location.href);
    if (url.searchParams.has("e2e_auth_boot")) {
      url.searchParams.delete("e2e_auth_boot");
      window.history.replaceState(null, "", url.toString());
    }
  } catch {
    /* ignore */
  }
}

export function AuthBootGate({ children, label }: Props) {
  const [state, setState] = useState<AuthBootState>(() => authBoot.getState());
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const unsub = authBoot.subscribe(setState);
    if (readFailureSeam()) {
      setError("Simulated authBoot failure (e2e)");
      return unsub;
    }
    let cancelled = false;
    authBoot.ready().catch((err) => {
      if (cancelled) return;
      setError(err instanceof Error ? err.message : "Failed to initialize session");
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [attempt]);

  const retry = () => {
    clearFailureSeam();
    setError(null);
    setAttempt((n) => {
      const next = n + 1;
      // Telemetry hook: emit the retry attempt so log/telemetry listeners
      // (and E2E) can observe recovery activity. Payload is validated against
      // the shared schema so we cannot accidentally ship a drifted shape.
      if (typeof window !== "undefined") {
        try {
          const detail: AuthBootRetryDetail = AuthBootRetryDetailSchema.parse({ attempt: next });
          window.dispatchEvent(new CustomEvent(AUTH_BOOT_RETRY_EVENT, { detail }));
          (window as any).__ilwirAuthBootRetries =
            ((window as any).__ilwirAuthBootRetries ?? 0) + 1;
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  if (error) {
    return (
      <div
        role="alert"
        data-testid="auth-boot-error"
        data-auth-boot-attempt={attempt}
        className="grid min-h-dvh place-items-center bg-background px-6 text-center"
      >
        <div className="max-w-sm space-y-4">
          <h1 className="font-display text-xl font-semibold text-pearl">
            We couldn't restore your session
          </h1>
          <p className="text-sm text-mist" data-testid="auth-boot-error-message">
            {error}
          </p>
          <button
            type="button"
            onClick={retry}
            data-testid="auth-boot-retry"
            className="inline-flex items-center rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.25em] text-primary-foreground shadow-emerald-soft"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!state.ready) {
    return (
      <div data-testid="auth-boot-loading">
        <FullPageLoader label={label} />
      </div>
    );
  }

  return <>{children}</>;
}

