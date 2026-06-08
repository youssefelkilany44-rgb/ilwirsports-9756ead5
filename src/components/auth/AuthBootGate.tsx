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
import { FullPageLoader } from "@/components/ui/loading";

type Props = {
  children: ReactNode;
  /** Optional label shown beneath the spinner ("Loading admin…"). */
  label?: string;
};

export function AuthBootGate({ children, label }: Props) {
  const [state, setState] = useState<AuthBootState>(() => authBoot.getState());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = authBoot.subscribe(setState);
    authBoot.ready().catch((err) => {
      setError(err instanceof Error ? err.message : "Failed to initialize session");
    });
    return unsub;
  }, []);

  if (error) {
    return (
      <div
        role="alert"
        data-testid="auth-boot-error"
        className="grid min-h-dvh place-items-center bg-background px-6 text-center"
      >
        <div className="max-w-sm space-y-4">
          <h1 className="font-display text-xl font-semibold text-pearl">
            We couldn't restore your session
          </h1>
          <p className="text-sm text-mist">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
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
