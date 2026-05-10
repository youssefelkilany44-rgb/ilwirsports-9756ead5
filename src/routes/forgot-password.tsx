import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { forgotSchema } from "@/lib/validators/auth";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [{ title: "Forgot password — ILWIR" }] }),
  component: ForgotPage,
});

function ForgotPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = forgotSchema.safeParse({ email });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setSent(true);
    toast.success("Reset link sent. Check your email.");
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-10">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-2xl font-bold text-pearl">Forgot password</h1>
        <p className="mt-2 text-sm text-mist">We'll email you a secure link to reset it.</p>

        {sent ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-pearl">
            Check <span className="text-emerald-glow">{email}</span> for the reset link.
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />
            <button
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send reset link
            </button>
          </form>
        )}

        <Link to="/login" className="mt-6 inline-block text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl">
          ← Back to sign in
        </Link>
      </div>
    </div>
  );
}
