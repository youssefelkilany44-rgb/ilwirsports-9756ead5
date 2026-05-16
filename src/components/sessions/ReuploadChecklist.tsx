import {
  AlertTriangle,
  Banknote,
  Hash,
  User2,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";

export type ReuploadField = "amount" | "receiver" | "txn_id";

const FIELD_META: Record<
  ReuploadField,
  { icon: any; label: string; tip: string }
> = {
  amount: {
    icon: Banknote,
    label: "Amount paid",
    tip: "Make sure the RM value is fully visible — don't crop the decimals or currency symbol.",
  },
  receiver: {
    icon: User2,
    label: "Receiver name",
    tip: "Show the recipient's name (host or business). Avoid hiding it behind banking app badges.",
  },
  txn_id: {
    icon: Hash,
    label: "Transaction / Reference ID",
    tip: "Scroll to the success page where the reference code or DuitNow ID is shown clearly.",
  },
};

/**
 * Re-upload checklist — shown above the dropzone when the previous attempt
 * could not be read. Highlights which specific fields failed (amount,
 * receiver, transaction ID) so the user knows exactly what to fix this time.
 */
export function ReuploadChecklist({
  missingFields,
  confidence,
  reason,
}: {
  missingFields: ReuploadField[];
  confidence?: number | null;
  /** Optional host-supplied reason when status is reupload_requested. */
  reason?: string | null;
}) {
  const all: ReuploadField[] = ["amount", "receiver", "txn_id"];
  const missingSet = new Set(missingFields);
  const hasAnyMissing = missingFields.length > 0;

  return (
    <div className="mb-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3">
      <div className="mb-2 flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="flex-1">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.24em] text-amber-200">
            <RefreshCw className="h-3 w-3" />
            Fix before re-upload
          </p>
          <p className="mt-1 text-[11px] leading-snug text-pearl">
            {hasAnyMissing
              ? "Last screenshot was missing details we need to verify. Make sure the next one shows:"
              : confidence != null
                ? `Last scan came back low-confidence (${Math.round((confidence ?? 0) * 100)}%). A sharper screenshot should do it:`
                : "Use the checklist below to capture a cleaner screenshot:"}
          </p>
          {reason && (
            <p className="mt-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] italic text-amber-100">
              Host note: "{reason}"
            </p>
          )}
        </div>
      </div>

      <ul className="space-y-1.5">
        {all.map((key) => {
          const meta = FIELD_META[key];
          const failed = missingSet.has(key);
          const Icon = failed ? meta.icon : CheckCircle2;
          return (
            <li
              key={key}
              className={`flex items-start gap-2 rounded-xl px-2 py-1.5 text-[11px] leading-snug ${
                failed
                  ? "bg-amber-500/10 ring-1 ring-amber-400/30"
                  : "opacity-70"
              }`}
            >
              <Icon
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  failed ? "text-amber-300" : "text-emerald-glow"
                }`}
              />
              <span className={failed ? "text-pearl" : "text-mist"}>
                <span className="font-semibold">{meta.label}</span>
                {failed ? (
                  <>
                    {" — "}
                    <span className="text-mist">{meta.tip}</span>
                  </>
                ) : (
                  <span className="text-mist"> · looked good last time</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Derive which critical fields failed from receipt_flags / receipt_ocr. */
export function deriveMissingFields(
  flags: any,
  ocr: any,
): ReuploadField[] {
  // Prefer the explicit list from the OCR pipeline.
  const fromFlags = Array.isArray(flags?.missing_fields)
    ? (flags.missing_fields as ReuploadField[])
    : null;
  if (fromFlags && fromFlags.length) {
    return fromFlags.filter((f): f is ReuploadField =>
      f === "amount" || f === "receiver" || f === "txn_id",
    );
  }
  // Fallback: infer from the OCR snapshot.
  const missing: ReuploadField[] = [];
  if (ocr && ocr.amount_cents == null) missing.push("amount");
  if (ocr && !ocr.receiver_name) missing.push("receiver");
  if (ocr && !ocr.txn_id) missing.push("txn_id");
  return missing;
}
