/** Advisory receipt evidence; never a payment approval or a reason to resubmit. */
export type ReceiptOcrOutcome = { status: "pending" | "analyzed" | "ocr_failed"; confidence: "high_confidence" | "needs_review" | "mismatch" };
export function readReceiptOcrOutcome(value: unknown): ReceiptOcrOutcome {
  const r = value as {receipt_status?:unknown;receipt_confidence?:unknown} | null;
  const status = r?.receipt_status === "analyzed" || r?.receipt_status === "ocr_failed" ? r.receipt_status : "pending";
  const confidence = status === "analyzed" && (r?.receipt_confidence === "high_confidence" || r?.receipt_confidence === "mismatch") ? r.receipt_confidence : "needs_review";
  return {status,confidence};
}
export function ReceiptUploadGuidance({mode,attached}:{mode:string;attached:boolean}) {
  return <div className="mb-3 space-y-1 text-xs text-mist">
    <p className="font-semibold text-pearl">{mode==="sandbox"?"Use a test receipt image. Do not transfer real money.":"Upload a clear screenshot of your completed bank transfer."}</p>
    <p>Include the amount, currency, recipient and transaction reference. Accepted: PNG, JPG or HEIC, up to 10 MB.</p>
    {attached&&<p role="status">Image attached, not yet verified. We will check the transfer details before submitting it for review.</p>}
  </div>;
}
export function ReceiptReviewNotice({outcome,mode}:{outcome:ReceiptOcrOutcome;mode:string}) {
  const message=outcome.status==="ocr_failed"?"We could not automatically read your receipt. Our team can still review the submitted image."
    :outcome.status==="analyzed"&&outcome.confidence==="mismatch"?"The receipt amount or currency needs review. The submitted receipt is saved for the team to check."
    :outcome.status==="analyzed"&&outcome.confidence==="high_confidence"?"Receipt details detected. The amount and currency appear to match the order."
    :outcome.status==="analyzed"?"Receipt details detected, but some information needs manual review.":"Your receipt has been recorded for review.";
  return <div role="status" className="space-y-2 text-sm">
    <p className="font-semibold text-pearl">Receipt received — awaiting review</p>
    <p className="text-mist">{message}</p>
    <p className="text-xs text-mist">Payment is not confirmed. {mode==="sandbox"?"This is an isolated Sandbox review; no real payment is required.":"Wait for the store to verify the transfer. Do not pay or submit another receipt unless requested."}</p>
  </div>;
}
