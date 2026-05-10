import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { reportContent } from "@/lib/reports.functions";
import { Flag } from "lucide-react";

type TargetType = "user" | "club" | "session" | "tournament" | "product" | "message" | "gallery_item";

export function ReportButton({
  targetType,
  targetId,
  className,
  label,
}: {
  targetType: TargetType;
  targetId: string;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = useServerFn(reportContent);

  async function send() {
    if (!reason.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await submit({
        data: { target_type: targetType, target_id: targetId, reason, details: details || undefined },
      });
      setDone(true);
      setTimeout(() => {
        setOpen(false);
        setDone(false);
        setReason("");
        setDetails("");
      }, 1200);
    } catch (e: any) {
      setErr(e?.message ?? "Failed to submit");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        className={
          className ??
          "inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[11px] text-emerald-200/60 ring-1 ring-emerald-900/40 hover:text-rose-200 hover:ring-rose-400/40"
        }
        aria-label="Report"
      >
        <Flag className="h-3 w-3" />
        {label ?? "Report"}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6"
          >
            <h2 className="font-display text-lg font-bold text-emerald-50">Report {targetType.replace("_", " ")}</h2>
            <p className="mt-1 text-xs text-emerald-200/50">
              Help us keep ILWIR clean. Reports go to moderators.
            </p>

            <label className="mt-4 block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Reason</span>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
              >
                <option value="">Select…</option>
                <option value="spam">Spam</option>
                <option value="harassment">Harassment</option>
                <option value="hate_speech">Hate speech</option>
                <option value="inappropriate">Inappropriate content</option>
                <option value="scam">Scam / fraud</option>
                <option value="impersonation">Impersonation</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">Details (optional)</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
              />
            </label>

            {err && <p className="mt-2 text-xs text-rose-400">{err}</p>}
            {done && <p className="mt-2 text-xs text-emerald-300">Thank you — report received.</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
                Cancel
              </button>
              <button
                onClick={send}
                disabled={busy || !reason}
                className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy ? "Sending…" : "Submit report"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
