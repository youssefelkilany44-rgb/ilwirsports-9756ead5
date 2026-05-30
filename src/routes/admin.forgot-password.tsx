import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Shield } from "lucide-react";
import { authOrigin } from "@/lib/auth-origin";

export const Route = createFileRoute("/admin/forgot-password")({
  head: () => ({
    meta: [
      { title: "Admin · Reset password · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminForgotPassword,
});

function AdminForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/admin/reset-password`,
      });
      if (error) throw error;
      setSent(true);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not send reset email");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-gradient-to-br from-[#04140d] via-[#03110b] to-[#02080a] p-6">
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/40 bg-black/60 p-8 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
            <Shield className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-emerald-50">Reset password</h1>
            <p className="text-xs text-emerald-200/60">Admin console recovery</p>
          </div>
        </div>

        {sent ? (
          <p className="mt-6 text-sm text-emerald-100/80">
            If an admin account exists for <span className="font-medium">{email}</span>, a
            password-reset link is on its way.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-7 space-y-3">
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="bg-black/40 border-emerald-900/40 text-emerald-50 placeholder:text-emerald-200/30"
            />
            <Button
              type="submit"
              disabled={busy}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold"
            >
              {busy ? "Sending…" : "Send reset link"}
            </Button>
          </form>
        )}

        <div className="mt-6 text-center text-xs text-emerald-200/50">
          <Link to={"/admin/login" as never} className="hover:text-emerald-200">
            Back to admin sign-in
          </Link>
        </div>
      </div>
    </div>
  );
}
