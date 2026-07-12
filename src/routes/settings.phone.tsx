/**
 * Settings → Phone. Shows the user's saved number (read via the
 * `get_my_phone` RPC because sensitive `profiles.phone` is revoked from
 * authenticated for cross-user safety). Lets the owner inline-edit + save
 * a new E.164 number using the canonical `normalizeToE164` validator —
 * exactly what the AI Confirm-Calls pipeline dials.
 *
 * Onboarding owns first-time capture inside Step 2 of /onboarding. This screen
 * is the long-lived self-service editor.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { Phone, ShieldCheck, Loader2, Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BackButton } from "@/components/navigation/BackButton";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";
import { toast } from "sonner";

export const Route = createFileRoute("/settings/phone")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Phone · Settings — ILWIR" }] }),
  component: PhoneSettingsPage,
});

function PhoneSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState<string | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState("");
  const [saving, setSaving] = useState(false);

  const validation = useMemo(() => {
    if (!raw.trim()) return { state: "empty" as const };
    const r = normalizeToE164(raw);
    if (r.ok) return { state: "valid" as const, e164: r.e164 };
    return { state: "invalid" as const, message: describeNormalizeError(r) };
  }, [raw]);

  const load = async () => {
    const { currentUserId } = await import("@/lib/current-user");
    const uid = await currentUserId();
    if (!uid) {
      setLoading(false);
      return;
    }
    const { data } = await supabase.rpc("get_my_phone");
    const row = Array.isArray(data) ? (data[0] as any) : (data as any);
    setPhone(row?.phone ?? null);
    setVerifiedAt(row?.phone_verified_at ?? null);
    setRaw(row?.phone ?? "");
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    if (validation.state !== "valid") return;
    setSaving(true);
    try {
      const uid = getClientUserId();
      if (!uid) throw new Error("Lost session — please sign in again.");
      const { error } = await supabase
        .from("profiles")
        .update({ phone: validation.e164, phone_verified_at: null })
        .eq("id", uid);
      if (error) throw error;
      toast.success("Number updated.");
      setEditing(false);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background pb-12 text-pearl">
      <header className="flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/settings/account/edit" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Profile
          </p>
          <h1 className="font-display text-2xl font-bold">Mobile number</h1>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-md space-y-4 px-5">
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          {loading ? (
            <div className="flex items-center gap-3 text-mist text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : editing ? (
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-mist">
                  Mobile number
                </span>
                <div
                  className={`mt-2 flex items-center gap-2 rounded-xl border bg-background px-3 transition-colors ${
                    validation.state === "invalid"
                      ? "border-rose-500/40"
                      : validation.state === "valid"
                        ? "border-emerald-500/50"
                        : "border-white/10"
                  }`}
                >
                  <Phone className="h-4 w-4 text-emerald-300/70" />
                  <Input
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+60 12 345 6789"
                    className="border-0 bg-transparent shadow-none focus-visible:ring-0"
                    value={raw}
                    onChange={(e) => setRaw(e.target.value)}
                  />
                  {validation.state === "valid" && (
                    <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                  )}
                </div>
                {validation.state === "valid" && (
                  <p className="mt-1 text-[11px] text-emerald-300">
                    Will dial as <span className="font-mono">{validation.e164}</span>
                  </p>
                )}
                {validation.state === "invalid" && (
                  <p role="alert" className="mt-1 text-[11px] text-rose-300">
                    {validation.message} — try <span className="font-mono">+60 12 345 6789</span>
                  </p>
                )}
              </label>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={save}
                  disabled={validation.state !== "valid" || saving}
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Save
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditing(false);
                    setRaw(phone ?? "");
                  }}
                >
                  Cancel
                </Button>
              </div>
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
              <Button className="mt-4 w-full" onClick={() => setEditing(true)}>
                <Pencil className="mr-2 h-4 w-4" /> Change number
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-mist">
                No number on file. Add one so your squad and ILWIR can reach you for matches.
              </p>
              <Button className="mt-4 w-full" onClick={() => setEditing(true)}>
                Add your number
              </Button>
            </>
          )}
        </section>

        <p className="px-1 text-[11px] text-mist/70">
          Only your captain and ILWIR see it. Never shared. Used by ILWIR's assistant to confirm
          your spot for matches — turn AI calls off anytime in Settings → Notifications.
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
