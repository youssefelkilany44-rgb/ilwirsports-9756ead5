import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogIn, Loader2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { clearAuthLapse } from "@/lib/auth-lapse";
import { reportClientError } from "@/lib/error-reporter";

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
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    const handler = () => {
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

  const signInGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", window.location.pathname + window.location.search);
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: callback.toString(),
      });
      if (result.error) setErrorMsg(result.error.message ?? "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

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
            Your session expired. Sign in again and we'll bring you right back to where you were.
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
            className="w-full rounded-md border border-border bg-card px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Email"
          />
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-md border border-border bg-card px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Password"
          />
          {errorMsg && (
            <p role="alert" className="text-xs text-red-400">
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

        <button
          type="button"
          onClick={signInGoogle}
          disabled={busy}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60"
        >
          Continue with Google
        </button>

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
