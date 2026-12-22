import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, LogIn, Loader2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { APPLE_SIGN_IN_ENABLED } from "@/lib/auth-provider-availability";
import { lovable } from "@/integrations/lovable";
import { clearAuthLapse } from "@/lib/auth-lapse";
import { reportClientError } from "@/lib/error-reporter";

function isInAppWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram|Line\/|TikTok|Snapchat|WeChat|MicroMessenger|;\s*wv\)/i.test(
    navigator.userAgent,
  );
}

/**
 * Friendly "session expired" modal sheet.
 *
 * Listens to the `ilwir:auth-lapse-prompt` window event (dispatched by the
 * __root auth-lapse handler after a failed silent refresh). Lets the user
 * sign in inline without losing their place in the app, instead of being
 * hard-redirected to /login. Falls back to a full navigation to /login if
 * the user prefers.
 */
export function SessionExpiredSheet() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    const handler = () => {
      let deliberate = false;
      try {
        deliberate = window.sessionStorage.getItem("ilwir:signed-out") === "1";
        if (deliberate) window.sessionStorage.removeItem("ilwir:signed-out");
      } catch {
        deliberate = false;
      }
      setSignedOut(deliberate);
      setErrorMsg(null);
      setOpen(true);
    };
    window.addEventListener("ilwir:auth-lapse-prompt", handler);
    return () => window.removeEventListener("ilwir:auth-lapse-prompt", handler);
  }, []);

  const finish = () => {
    clearAuthLapse();
    setOpen(false);
    setPassword("");
    void qc.invalidateQueries();
    router.invalidate();
  };

  const signInEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setErrorMsg("Email or password is incorrect. Please try again.");
        return;
      }
      finish();
    } catch (err) {
      setErrorMsg("Couldn't sign you in. Please try again.");
      void reportClientError({
        source: "session-expired-sheet.signin",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const signInOAuth = async (provider: "google" | "apple") => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", window.location.pathname + window.location.search);
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: callback.toString(),
      });
      if (result.error) {
        setErrorMsg(
          result.error.message ??
            `${provider === "apple" ? "Apple" : "Google"} sign-in failed.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const inAppWebView = open && isInAppWebView();

  const goToLogin = () => {
    setOpen(false);
    const next = window.location.pathname + window.location.search;
    router.navigate({ to: "/login", search: { redirect: next } as never });
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) setOpen(false);
      }}
    >
      <SheetContent
        side="bottom"
        className="rounded-t-2xl border-t border-border bg-background pb-[calc(env(safe-area-inset-bottom)+1.25rem)]"
        data-testid="session-expired-sheet"
      >
        <SheetHeader className="text-left">
          <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground">
            <LogIn className="h-4 w-4" />
          </div>
          <SheetTitle>Sign in to continue</SheetTitle>
          <SheetDescription>
            {signedOut
              ? "You're signed out. Sign in whenever you're ready."
              : "Your session expired. Sign in again and we'll bring you right back to where you were."}
          </SheetDescription>
        </SheetHeader>

        <form className="mt-5 space-y-3" onSubmit={signInEmail}>
          <input
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full rounded-md border border-border bg-card px-3 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Email"
          />
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-md border border-border bg-card px-3 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Password"
          />
          {errorMsg && (
            <p role="alert" className="text-xs text-destructive">
              {errorMsg}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !email || !password}
            aria-busy={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="mt-3 flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
        </div>

        {inAppWebView && (
          <div
            role="note"
            data-testid="session-expired-webview-notice"
            className="mt-3 flex items-start gap-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-foreground"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden />
            <span>
              In-app browsers may block Google or Apple sign-in. Open in Safari or Chrome, or sign
              in with email above.
            </span>
          </div>
        )}

        <div className="mt-3 space-y-2">
          <button
            type="button"
            data-testid="session-expired-google-btn"
            onClick={() => void signInOAuth("google")}
            disabled={busy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
          >
            Continue with Google
          </button>
          {APPLE_SIGN_IN_ENABLED && (
          <button
            type="button"
            data-testid="session-expired-apple-btn"
            onClick={() => void signInOAuth("apple")}
            disabled={busy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
          >
            Continue with Apple
          </button>
          )}
        </div>

        <button
          type="button"
          onClick={goToLogin}
          className="mt-4 block w-full text-center text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          Go to full sign-in page
        </button>
      </SheetContent>
    </Sheet>
  );
}
