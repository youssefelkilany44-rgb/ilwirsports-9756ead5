/**
 * Settings → Phone. Shows the user's current verified phone and a one-tap
 * "Change / re-verify" CTA that routes into the shared OTP flow at
 * /onboarding/phone (reused so behavior + branded copy stay in one place).
 */
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { Phone, ShieldCheck, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/settings/phone")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Phone · Settings — ILWIR" }] }),
  component: PhoneSettingsPage,
});

function PhoneSettingsPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState<string | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const uid = getClientUserId();
      if (!uid) { setLoading(false); return; }
      // Sensitive columns (phone, phone_verified_at) are revoked from anon/authenticated
      // on `profiles`; read self-row via SECURITY DEFINER RPC instead.
      const { data } = await supabase.rpc("get_my_phone");
      const row = Array.isArray(data) ? (data[0] as any) : (data as any);

      if (cancelled) return;
      setPhone(row?.phone ?? null);
      setVerifiedAt(row?.phone_verified_at ?? null);
      setLoading(false);

    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="min-h-dvh bg-background pb-12 text-pearl">
      <header className="flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/settings/account/edit" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">Profile</p>
          <h1 className="font-display text-2xl font-bold">Mobile number</h1>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-md space-y-4 px-5">
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          {loading ? (
            <div className="flex items-center gap-3 text-mist text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : phone ? (
            <>
              <div className="flex items-start gap-3">
                <Phone className="mt-1 h-5 w-5 text-emerald-300" />
                <div className="flex-1">
                  <p className="font-mono text-lg">{phone}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-200">
                    {verifiedAt ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified {new Date(verifiedAt).toLocaleDateString()}
                      </>
                    ) : (
                      <span className="text-amber-300">Not yet verified</span>
                    )}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-mist">
              No number on file. Add one so your squad and ILWIR can reach you for matches.
            </p>
          )}
        </section>

        <Button
          className="w-full"
          onClick={() => navigate({ to: "/onboarding/phone", search: { next: "/settings/phone" } as never })}
        >
          {phone ? "Change or re-verify" : "Add your number"}
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>

        <p className="px-1 text-[11px] text-mist/70">
          Only your captain and ILWIR see it. Never shared. Verified via SMS — no ego, just ILWIR.
        </p>

        <p className="px-1 text-[11px] text-mist/60">
          <Link to={"/settings/account/edit" as any} className="underline-offset-4 hover:underline">
            ← Back to profile
          </Link>
        </p>
      </main>
    </div>
  );
}
