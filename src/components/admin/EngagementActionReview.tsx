import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { adminUserAction } from "@/lib/admin-user-engagement.functions";
import { useI18n } from "@/lib/i18n";

type Result = Awaited<ReturnType<typeof adminUserAction>>;
type Channel = "push" | "email" | "discount";
const button = "min-h-11 rounded-md border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
const field = "min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const campaignPath = "/admin/notifications/campaigns";
function myt(iso: string | null) {
  return iso ? new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso)) + " MYT" : "Next allowed worker tick";
}

export function EngagementActionReview({ userId, channel, onClose, onPendingChange }: {
  userId: string; channel: Channel; onClose: () => void; onPendingChange: (pending: boolean) => void;
}) {
  const action = useServerFn(adminUserAction);
  const { locale } = useI18n();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);

  async function request(confirm = false) {
    if (lock.current) return;
    if (confirm && result?.state !== "email_preview") return;
    lock.current = true;
    setBusy(true); onPendingChange(true); setError("");
    try {
      const response = await action({ data: {
        userId, channel,
        ...(channel === "email" ? { title, body, locale, ...(confirm && result?.state === "email_preview" ? { confirmToken: result.confirm_token } : {}) } : {}),
      } });
      setResult(response);
    } catch {
      setResult(null);
      if (confirm) setUncertain(true);
      setError(confirm
        ? "Queue confirmation could not be verified. Check campaign receipts before trying again."
        : "This action is unavailable. No completed action is being claimed.");
    } finally {
      lock.current = false; setBusy(false); onPendingChange(false);
    }
  }
  useEffect(() => { if (channel !== "email") void request(); }, []);

  const edit = (change: () => void) => { change(); setResult(null); setError(""); };
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogTitle>{channel === "email" ? "Review email" : channel === "push" ? "Review push recipient" : "Existing account reward"}</DialogTitle>
      <DialogDescription>Selected account: <span className="break-all">{userId}</span></DialogDescription>
      {channel === "email" && <>
        <p className="text-sm text-muted-foreground">Only this account is considered. Current consent, suppression, the shared contact cap, and 22:00–08:00 MYT quiet hours apply.</p>
        <label className="space-y-1 text-sm">Subject<input aria-label="Email subject" className={field} value={title} maxLength={120} disabled={busy || uncertain || result?.state === "email_queued"} onChange={e => edit(() => setTitle(e.target.value))} /></label>
        <label className="space-y-1 text-sm">Message<textarea aria-label="Email message" className={field + " min-h-28"} value={body} maxLength={1000} disabled={busy || uncertain || result?.state === "email_queued"} onChange={e => edit(() => setBody(e.target.value))} /></label>
        {!uncertain && result?.state !== "email_queued" && <button className={button} disabled={busy || !title.trim() || !body.trim()} onClick={() => void request()}>Preview this email</button>}
      </>}
      {busy && <p role="status" className="text-sm">Checking the authoritative receipt…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result?.state === "email_preview" && <div className="space-y-3 rounded-md border border-border p-3 text-sm">
        <p className="font-semibold break-words">{result.preview.title}</p>
        <p className="whitespace-pre-wrap break-words">{result.preview.body}</p>
        <p>Eligible: {result.preview.eligible_recipients} · opted in: {result.preview.consented_recipients} · capped: {result.preview.daily_cap_suppressed} · other exclusions: {result.preview.other_suppressed}</p>
        <p>Schedule: {myt(result.preview.scheduled_for)}</p>
        {result.preview.activation !== "enabled" && <p>Email campaigns are not active. This is a preview only.</p>}
        {result.preview.eligible_recipients === 0 && <p>No recipient is eligible. Consent and exclusions cannot be overridden here.</p>}
        <button className={button} disabled={busy || result.preview.activation !== "enabled" || result.preview.eligible_recipients !== 1} onClick={() => void request(true)}>Approve and queue this email</button>
      </div>}
      {result?.state === "email_queued" && <div role="status" className="space-y-2 text-sm">
        <p>Queue receipt recorded for {result.approved_recipients} account. Provider acceptance and inbox delivery are not yet recorded.</p>
        <p className="break-all">Campaign: {result.campaign_id}</p><p>{myt(result.scheduled_for)}</p>
        {result.audit_failed && <p>The campaign committed, but its audit acknowledgement needs reconciliation.</p>}
      </div>}
      {result?.state === "review_required" && <div className="space-y-3 text-sm">
        <p>{result.message}</p>
        <a className={button + " inline-flex items-center"} href={campaignPath + "?recipientId=" + encodeURIComponent(result.recipient_id)}>Open exact recipient in Campaign Center</a>
      </div>}
      {result?.state === "unavailable" && <p role="alert" className="text-sm">The commerce reward authority is unavailable. No reward was issued or changed.</p>}
      {result?.state === "reward_receipt" && (result.reward.status === "none"
        ? <p className="text-sm">No account-bound free-product reward is recorded. Rewards can only be issued by an eligible free claim under an approved commerce policy.</p>
        : <div className="space-y-2 text-sm">
          <p>Existing reward: {result.reward.percent}% on eligible purchases · {result.reward.status.replace(/_/g, " ")}</p>
          <p className="break-all">Code: {result.reward.code}</p><p>Expires {myt(result.reward.expires_at)}</p>
          <p>Checkout verifies the eligible products and current policy. This action only read the existing receipt.</p>
        </div>)}
      {(uncertain || result?.state === "email_queued") && <a className={button + " inline-flex items-center"} href={campaignPath}>Review campaign receipts</a>}
      <button className={button} disabled={busy} onClick={onClose}>Close review</button>
    </DialogContent>
  </Dialog>;
}
