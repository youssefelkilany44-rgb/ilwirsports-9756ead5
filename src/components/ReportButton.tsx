import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { reportContent } from "@/lib/reports.functions";
import { Flag } from "lucide-react";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";

type TargetType =
  | "user"
  | "club"
  | "session"
  | "tournament"
  | "product"
  | "message"
  | "gallery_item";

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
  const submit = useServerFn(reportContent);

  async function send() {
    if (!reason.trim()) {
      toast.error("Please choose a reason");
      return;
    }
    setBusy(true);
    try {
      await submit({
        data: {
          target_type: targetType,
          target_id: targetId,
          reason,
          details: details || undefined,
        },
      });
      toast.success("Report received. Jazakum Allahu khairan.");
      setOpen(false);
      setReason("");
      setDetails("");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to submit report");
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
          "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-mist hover:text-rose-300"
        }
        aria-label="Report"
      >
        <Flag className="h-3 w-3" />
        {label ?? "Report"}
      </button>

      <PremiumSheet
        open={open}
        onClose={() => setOpen(false)}
        tone="emerald"
        eyebrow={
          <>
            <Flag className="h-3.5 w-3.5" />
            Report {targetType.replace("_", " ")}
          </>
        }
        title="Help keep ILWIR clean"
      >
        <p className="text-xs text-mist">Reports go to moderators. Jazakum Allahu khairan.</p>

        <label className="mt-4 block">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
            Reason
          </span>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl outline-none focus:border-emerald-core/50"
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
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
            Details (optional)
          </span>
          <textarea
            rows={3}
            maxLength={2000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl outline-none focus:border-emerald-core/50"
          />
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <PremiumButton variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </PremiumButton>
          <PremiumButton
            variant="primary"
            size="sm"
            onClick={send}
            loading={busy}
            disabled={busy || !reason}
          >
            Submit report
          </PremiumButton>
        </div>
      </PremiumSheet>
    </>
  );
}
