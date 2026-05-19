import { useEffect, useState } from "react";
import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ShieldAlert,
  HeartCrack,
  Download,
  Loader2,
  Clock,
  UserX,
  Undo2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import {
  requestAccountDeletion,
  cancelAccountDeletion,
  getDeletionStatus,
} from "@/lib/account.functions";

export const Route = createFileRoute("/settings/data/delete")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Delete account · Settings — ILWIR" }] }),
  component: DeletePage,
});

type Status =
  | { requested: false }
  | { requested: true; requested_at: string; purge_at: string; days_remaining: number };

function DeletePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const getStatus = useServerFn(getDeletionStatus);
  const requestDel = useServerFn(requestAccountDeletion);
  const cancelDel = useServerFn(cancelAccountDeletion);

  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const s = (await getStatus()) as Status;
      setStatus(s);
    } catch {
      setStatus({ requested: false });
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function confirmDelete() {
    if (confirmText !== "DELETE") {
      toast.error('Type DELETE to confirm.');
      return;
    }
    setBusy(true);
    try {
      await requestDel({ data: { confirm: "DELETE" } });
      toast.success("Account marked for deletion. You have 30 days to change your mind.");
      await supabase.auth.signOut();
      navigate({ to: "/login" });
    } catch (e: any) {
      setBusy(false);
      toast.error(e?.message ?? "Couldn't submit deletion.");
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await cancelDel();
      toast.success("Welcome back. Your account is safe.");
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't cancel.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.08 25 / 0.25), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/data"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-rose-300">
            Account
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Delete account</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-4 px-5">
        {status === null && (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}

        {status?.requested && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5">
              <Clock className="h-7 w-7 text-amber-300" />
              <p className="mt-3 font-display text-base text-pearl">
                Deletion scheduled — {status.days_remaining} day{status.days_remaining === 1 ? "" : "s"} remaining
              </p>
              <p className="mt-2 text-[12px] text-mist">
                Your account is held in a grace period until{" "}
                <span className="text-pearl">
                  {new Date(status.purge_at).toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
                . Cancel anytime before then to restore everything exactly as it was.
              </p>
            </div>
            <button
              type="button"
              onClick={cancel}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-emerald-100 active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
              {busy ? "Restoring…" : "Cancel deletion"}
            </button>
          </div>
        )}

        {status && !status.requested && step === 1 && (
          <>
            <div className="rounded-2xl border border-border bg-card/50 p-5">
              <HeartCrack className="h-7 w-7 text-rose-300" />
              <p className="mt-3 font-display text-base text-pearl">We'll be honest with you</p>
              <p className="mt-2 text-[12px] leading-relaxed text-mist">
                Deletion is permanent after 30 days. Sessions you hosted, messages you sent,
                achievements you earned — they're erased. Take a breath. Some things are worth
                pausing instead of leaving.
              </p>
            </div>
            <Link
              to="/settings/data/export"
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card/50 px-6 py-3.5 text-sm text-pearl active:scale-[0.98]"
            >
              <Download className="h-4 w-4" />
              Download my data first
            </Link>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-300 active:scale-[0.98]"
            >
              I understand — continue
            </button>
          </>
        )}

        {status && !status.requested && step === 2 && (
          <>
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5">
              <ShieldAlert className="h-7 w-7 text-rose-300" />
              <p className="mt-3 font-display text-base text-pearl">What happens next</p>
              <ul className="mt-3 space-y-1.5 text-[12px] text-mist">
                <li>• You'll be signed out on every device immediately.</li>
                <li>• Your account holds for 30 days — sign back in to restore.</li>
                <li>• After 30 days, all data is permanently purged.</li>
                <li>• Your username becomes available to others.</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border px-6 py-3 text-sm text-mist active:scale-[0.98]"
            >
              Go back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-300 active:scale-[0.98]"
            >
              Continue
            </button>
          </>
        )}

        {status && !status.requested && step === 3 && (
          <>
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5">
              <p className="font-display text-sm text-pearl">
                Type <span className="font-mono text-rose-200">DELETE</span> to confirm.
              </p>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                className="mt-3 w-full rounded-lg border border-border bg-background/60 px-3 py-2.5 font-mono text-sm tracking-widest text-pearl outline-none focus:border-rose-400/40"
              />
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border px-6 py-3 text-sm text-mist active:scale-[0.98]"
            >
              Go back
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={busy || confirmText !== "DELETE"}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/15 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-100 active:scale-[0.98] disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserX className="h-4 w-4" />}
              {busy ? "Submitting…" : "Delete my account"}
            </button>
          </>
        )}
      </main>
    </div>
  );
}
