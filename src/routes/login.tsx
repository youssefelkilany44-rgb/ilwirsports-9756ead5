import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, Apple } from "lucide-react";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in — ILWIR" }] }),
  component: LoginPage,
});

function LoginPage() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background px-6 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 60% at 50% 10%, oklch(0.42 0.12 160 / 0.4), transparent 70%), radial-gradient(50% 40% at 80% 100%, oklch(0.55 0.10 82 / 0.18), transparent 70%)",
        }}
      />

      <div className="relative z-10 flex w-full flex-col items-center text-center">
        <div className="mt-10 grid h-16 w-16 place-items-center rounded-2xl bg-gradient-emerald shadow-emerald-soft">
          <span className="font-display text-3xl font-bold text-primary-foreground">I</span>
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.4em] text-emerald-glow">ILWIR Sports</p>
        <h1 className="mt-2 font-display text-[32px] font-bold leading-[1.05] text-pearl">
          No Ego.<br/>Just <span className="text-gradient-gold">ILWIR</span>.
        </h1>
        <p className="mt-3 max-w-xs text-sm text-mist">
          Sign in to play, lead, and grow with the Muslim athlete community.
        </p>
      </div>

      <div className="relative z-10 w-full max-w-sm space-y-3">
        <button className="flex w-full items-center justify-center gap-3 rounded-full bg-pearl px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-onyx">
          <svg className="h-4 w-4" viewBox="0 0 24 24"><path fill="#EA4335" d="M12 10v4h5.6c-.3 1.6-2 4.6-5.6 4.6-3.4 0-6.1-2.8-6.1-6.2S8.6 6.2 12 6.2c1.9 0 3.2.8 4 1.5l2.7-2.6C16.9 3.6 14.7 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.5H12z"/></svg>
          Continue with Google
        </button>
        <button className="flex w-full items-center justify-center gap-3 rounded-full border border-border bg-card px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl">
          <Apple className="h-4 w-4" /> Continue with Apple
        </button>
        <button className="flex w-full items-center justify-center gap-3 rounded-full border border-border bg-card px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl">
          <Mail className="h-4 w-4" /> Continue with email
        </button>

        <Link
          to="/onboarding"
          className="block w-full rounded-full bg-gradient-gold px-6 py-3.5 text-center font-display text-sm font-bold uppercase tracking-[0.2em] text-onyx shadow-gold-soft"
        >
          Bismillah · create account
        </Link>

        <p className="pt-3 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          By continuing you accept our terms · Iman · Respect
        </p>
      </div>
    </div>
  );
}
