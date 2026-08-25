import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthReady } from "@/hooks/use-user-id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Shield } from "lucide-react";

export const Route = createFileRoute("/admin/reset-password")({
  head: () => ({
    meta: [
      { title: "Admin · Set new password · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminResetPassword,
});

function AdminResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  // Supabase fires PASSWORD_RECOVERY once the recovery token in the URL hash
  // has been exchanged for a session. Until then the updateUser call below
  // would fail. We also seed `ready` from the centralized auth-boot snapshot
  // so a hot reload (already signed-in) doesn't sit on the disabled state.
  const { user, isReady: authReady } = useAuthReady();
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (authReady && user) setReady(true);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [authReady, user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return toast.error("Password must be at least 8 characters");
    if (password !== confirm) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password updated");
      navigate({ to: "/admin/login" as never });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not update password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-gradient-to-br from-background via-background to-background p-6">
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/40 bg-black/60 p-8 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
            <Shield className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-emerald-50">Set new password</h1>
            <p className="text-xs text-emerald-200/60">Admin console recovery</p>
          </div>
        </div>

        {!ready ? (
          <p className="mt-6 text-sm text-emerald-100/70">
            Waiting for the recovery link… If you opened this page directly, request a new link from
            the forgot-password page.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-7 space-y-3">
            <Input
              type="password"
              placeholder="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className="bg-black/40 border-emerald-900/40 text-emerald-50 placeholder:text-emerald-200/30"
            />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              className="bg-black/40 border-emerald-900/40 text-emerald-50 placeholder:text-emerald-200/30"
            />
            <Button
              type="submit"
              disabled={busy}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold"
            >
              {busy ? "Updating…" : "Update password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
