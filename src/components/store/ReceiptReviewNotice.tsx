/** Advisory receipt evidence; never a payment approval or a reason to resubmit. */
import { useI18n } from "@/lib/i18n";
export type ReceiptOcrOutcome = { status: "pending" | "analyzed" | "ocr_failed"; confidence: "high_confidence" | "needs_review" | "mismatch" };
export function readReceiptOcrOutcome(value: unknown): ReceiptOcrOutcome {
  const r = value as {receipt_status?:unknown;receipt_confidence?:unknown} | null;
  const status = r?.receipt_status === "analyzed" || r?.receipt_status === "ocr_failed" ? r.receipt_status : "pending";
  const confidence = status === "analyzed" && (r?.receipt_confidence === "high_confidence" || r?.receipt_confidence === "mismatch") ? r.receipt_confidence : "needs_review";
  return {status,confidence};
}
export function ReceiptUploadGuidance({mode,attached}:{mode:string;attached:boolean}) {
  const { t } = useI18n();
  return <div className="mb-3 space-y-1 text-xs text-mist">
    <p className="font-semibold text-pearl">{mode==="sandbox"?t("rc.upload.sandboxGuidance"):t("rc.upload.guidance")}</p>
    <p>{t("rc.upload.hint")}</p>
    {attached&&<p role="status">{t("rc.upload.attached")}</p>}
  </div>;
}
export function ReceiptReviewNotice({outcome,mode}:{outcome:ReceiptOcrOutcome;mode:string}) {
  const { t } = useI18n();
  const message=outcome.status==="ocr_failed"?t("rc.review.ocrFailed")
    :outcome.status==="analyzed"&&outcome.confidence==="mismatch"?t("rc.review.mismatch")
    :outcome.status==="analyzed"&&outcome.confidence==="high_confidence"?t("rc.review.matched")
    :outcome.status==="analyzed"?t("rc.review.detectedReview"):t("rc.review.recorded");
  return <div role="status" className="space-y-2 text-sm">
    <p className="font-semibold text-pearl">{t("rc.review.title")}</p>
    <p className="text-mist">{message}</p>
    <p className="text-xs text-mist">{t("rc.review.notConfirmed")} {mode==="sandbox"?t("rc.review.sandboxNote"):t("rc.review.waitVerify")}</p>
  </div>;
}
