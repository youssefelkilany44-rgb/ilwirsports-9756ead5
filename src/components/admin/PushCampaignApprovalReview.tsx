import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { approvePushCampaign } from "@/lib/push-campaign-approval.functions";

type Result = Awaited<ReturnType<typeof approvePushCampaign>>;
const button =
  "min-h-11 rounded-md border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
const productLaunchRejections = new Map<string, string>([
  [
    "mcp_product_launch_cap_reached",
    "The product-launch campaign limit is currently reached. Close this review, inspect recent campaign receipts and request a fresh preview when the limit allows.",
  ],
  [
    "mcp_product_launch_cap_unavailable",
    "The product-launch campaign limit could not be verified. Close this review and inspect current receipts before requesting a fresh preview.",
  ],
  [
    "mcp_product_launch_source_changed",
    "The product changed after this launch draft was created. Close this review and create a fresh launch draft from the current product.",
  ],
  [
    "mcp_product_launch_source_invalid",
    "The product publication state, price or currency could not be verified. Review the product and create a fresh launch draft.",
  ],
  [
    "mcp_product_launch_draft_immutable",
    "This launch draft no longer matches its recorded product and message. Close this review and create a fresh launch draft.",
  ],
]);
function message(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  const known: Record<string, string> = {
    push_approval_not_deployed:
      "The push approval service has not been deployed. The campaign is saved as a draft.",
    push_approval_activation_disabled:
      "Push campaign approval is inactive. The campaign remains a draft.",
    push_campaign_preview_changed:
      "The message, audience or permissions changed. Close this review and request a fresh preview.",
    confirm_token_stale: "This preview is stale. Close this review and request a fresh preview.",
    confirm_token_expired: "This preview expired. Close this review and request a fresh preview.",
    push_approval_no_eligible_recipients:
      "No account is currently eligible. Consent and exclusions cannot be overridden here.",
  };
  return (
    productLaunchRejections.get(code) ??
    known[code] ??
    "Approval could not be verified. Review current campaign receipts before trying again."
  );
}
function schedule(iso: string | null) {
  return iso
    ? new Intl.DateTimeFormat("en-MY", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kuala_Lumpur",
      }).format(new Date(iso)) + " MYT"
    : "Next allowed worker tick";
}
export function PushCampaignApprovalReview({
  campaignId,
  scheduledAt,
  onClose,
  onConfirmed,
}: {
  campaignId: string;
  scheduledAt: string | null;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const approve = useServerFn(approvePushCampaign);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);
  const token = useRef<string | undefined>(undefined);
  async function request(confirm = false) {
    if (lock.current || (confirm && !token.current)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await approve({
        data: {
          id: campaignId,
          scheduled_at: scheduledAt,
          ...(confirm ? { confirm_token: token.current } : {}),
        },
      });
      setResult(next);
      setUncertain(false);
      if (next.state === "preview") token.current = next.confirm_token;
      else onConfirmed();
    } catch (failure) {
      setError(message(failure));
      if (confirm) {
        const rejected = failure instanceof Error && productLaunchRejections.has(failure.message);
        setUncertain(!rejected);
        if (rejected) {
          // These exact authority errors roll back the approval transaction.
          // A fresh product draft or preview is required, not an uncertain retry.
          token.current = undefined;
          setResult(null);
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void request();
  }, []);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Approve push campaign</DialogTitle>
        <DialogDescription>
          The draft is saved. Review the exact message, audience and schedule before approval.
        </DialogDescription>
        {busy && (
          <p role="status" className="text-sm">
            Checking campaign approval…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {result?.state === "preview" && (
          <div className="space-y-3 text-sm">
            <h3 className="font-semibold break-words">{result.preview.payload.title}</h3>
            <p className="whitespace-pre-wrap break-words">{result.preview.payload.body}</p>
            <p className="break-all">Link: {result.preview.payload.url ?? "None"}</p>
            <p>
              Category: {result.preview.payload.category} · draft revision {result.preview.revision}
            </p>
            <p>Schedule: {schedule(result.preview.payload.scheduled_at)}</p>
            <details>
              <summary className="cursor-pointer">Exact audience and media</summary>
              <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-2 text-xs">
                {JSON.stringify(
                  {
                    audience: result.preview.payload.audience,
                    icon: result.preview.payload.icon_url,
                    image: result.preview.payload.image_url,
                    test: result.preview.payload.is_test,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
            <p>
              Candidate accounts: {result.preview.candidate_recipients} · excluded:{" "}
              {result.preview.excluded_recipients} · eligible accounts to approve:{" "}
              {result.preview.eligible_recipients}
            </p>
            <p className="text-muted-foreground">
              Approval will freeze this exact account set. Current permissions, shared contact caps
              and quiet hours are checked again before each provider attempt. Approval is not
              provider acceptance or device delivery.
            </p>
            {result.preview.activation !== "enabled" && (
              <p>Push approval is inactive. This review cannot queue the draft.</p>
            )}
            <button
              className={button}
              disabled={
                busy ||
                uncertain ||
                result.preview.activation !== "enabled" ||
                result.preview.eligible_recipients === 0
              }
              onClick={() => void request(true)}
            >
              Approve exact push campaign
            </button>
          </div>
        )}
        {uncertain && (
          <div className="space-y-2 text-sm">
            <p>
              The approval response is unresolved. Reconciliation uses the same approval token and
              never creates a new campaign.
            </p>
            <button className={button} disabled={busy} onClick={() => void request(true)}>
              Reconcile this approval
            </button>
          </div>
        )}
        {result?.state === "confirmed" && (
          <div role="status" className="space-y-2 text-sm">
            <p>Approval receipt recorded. Campaign status: {result.campaign_status}.</p>
            <p>
              Approved accounts: {result.approved_recipients} · {schedule(result.scheduled_at)}
            </p>
            <p>
              Provider acceptance and device delivery have not been read. Review monitoring for
              those receipts.
            </p>
            {result.replayed && (
              <p>This is the existing approval receipt. No new campaign was created.</p>
            )}
          </div>
        )}
        <a className={button + " inline-flex items-center"} href="/admin/notifications/monitoring">
          Review monitoring receipts
        </a>
        <button className={button} disabled={busy} onClick={onClose}>
          Close review
        </button>
      </DialogContent>
    </Dialog>
  );
}
