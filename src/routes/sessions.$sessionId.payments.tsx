import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Check,
  X,
  ImageIcon,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  Upload,
  MapPin,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import {
  clearDemoPayments,
  createSamplePayment,
  decidePayment,
  listJoinedParticipants,
  listPaymentMessages,
  listSessionPayments,
  sendPaymentMessage,
} from "@/lib/payments-flow.functions";

export const Route = createFileRoute("/sessions/$sessionId/payments")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Payments Console — ILWIR" }] }),
  component: PaymentsConsole,
});

function PaymentsConsole() {
  const { sessionId } = Route.useParams();
  const fn = useServerFn(listSessionPayments);
  const decide = useServerFn(decidePayment);
  const sample = useServerFn(createSamplePayment);
  const clearDemo = useServerFn(clearDemoPayments);
  const listParts = useServerFn(listJoinedParticipants);
  const qc = useQueryClient();
  const [openThread, setOpenThread] = useState<{
    pid: string;
    name: string;
  } | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoMethod, setDemoMethod] = useState<"venue" | "upload">("venue");
  const [demoParticipant, setDemoParticipant] = useState<string>("__host__");

  const queryKey = ["session-payments", sessionId];
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => fn({ data: { session_id: sessionId } }),
    refetchInterval: 10_000,
  });

  const { data: participants } = useQuery({
    queryKey: ["session-joined-participants", sessionId],
    queryFn: () => listParts({ data: { session_id: sessionId } }),
    enabled: demoOpen,
  });

  async function act(id: string, decision: "approved" | "rejected") {
    const prev = qc.getQueryData<any[]>(queryKey);
    qc.setQueryData<any[]>(queryKey, (rows) =>
      (rows ?? []).map((r) => (r.id === id ? { ...r, status: decision } : r)),
    );
    try {
      await decide({ data: { payment_id: id, decision } });
      toast.success(decision === "approved" ? "Receipt approved" : "Rejected");
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      qc.setQueryData(queryKey, prev);
      toast.error(e.message);
    }
  }

  async function seedSample() {
    setSeeding(true);
    try {
      await sample({
        data: {
          session_id: sessionId,
          method: demoMethod,
          participant_id:
            demoParticipant === "__host__" ? undefined : demoParticipant,
        },
      });
      toast.success(
        `Sample ${demoMethod === "upload" ? "receipt" : "pay-at-venue"} created`,
      );
      setDemoOpen(false);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSeeding(false);
    }
  }

  async function clearAllDemo() {
    setClearing(true);
    try {
      const res = await clearDemo({ data: { session_id: sessionId } });
      toast.success(`Cleared ${res.removed} demo row${res.removed === 1 ? "" : "s"}`);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setClearing(false);
    }
  }

  const groups = {
    pending: ((data ?? []) as any[]).filter((p) => p.status === "pending"),
    approved: ((data ?? []) as any[]).filter((p) => p.status === "approved"),
    rejected: ((data ?? []) as any[]).filter((p) => p.status === "rejected"),
  };
  const hasDemo = ((data ?? []) as any[]).some((r) =>
    (r.notes ?? "").startsWith("Demo"),
  );

  return (
    <div className="min-h-screen bg-background pb-10">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            Payments console
          </p>
          <h1 className="font-display text-base font-bold text-pearl">
            Approve receipts
          </h1>
        </div>
        {hasDemo && (
          <button
            onClick={clearAllDemo}
            disabled={clearing}
            className="flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-destructive disabled:opacity-50"
          >
            {clearing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="h-3 w-3" />
            )}
            Clear demo
          </button>
        )}
        <button
          onClick={() => setDemoOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold"
        >
          <Sparkles className="h-3 w-3" />
          Sample
          <ChevronDown
            className={`h-3 w-3 transition-transform ${demoOpen ? "rotate-180" : ""}`}
          />
        </button>
      </header>

      {demoOpen && (
        <div className="mx-5 mt-4 space-y-3 rounded-2xl border border-gold/30 bg-gold/5 p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            Demo payment
          </p>
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
              Method
            </p>
            <div className="flex gap-2">
              {(["venue", "upload"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setDemoMethod(m)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] ${
                    demoMethod === m
                      ? "border-gold bg-gold/20 text-gold"
                      : "border-border bg-card text-mist"
                  }`}
                >
                  {m === "venue" ? (
                    <MapPin className="h-3.5 w-3.5" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {m === "venue" ? "Pay at venue" : "Receipt upload"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-mist">
              Participant
            </p>
            <select
              value={demoParticipant}
              onChange={(e) => setDemoParticipant(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-[12px] text-pearl"
            >
              <option value="__host__">Host (me)</option>
              {((participants as any[]) ?? []).map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.profiles?.display_name ?? p.profiles?.username ?? p.user_id}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={seedSample}
            disabled={seeding}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-50"
          >
            {seeding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Create sample payment
          </button>
        </div>
      )}

      <div className="space-y-6 px-5 pt-5">
        {isLoading && (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
        {!isLoading && (data ?? []).length === 0 && (
          <div className="rounded-3xl border border-border bg-gradient-onyx p-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              No payments yet
            </p>
            <h2 className="mt-1 font-display text-lg font-bold text-pearl">
              Waiting on your players
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-mist">
              Rows appear here the moment a participant chooses how to pay on
              the session page.
            </p>
            <ul className="mt-4 space-y-3">
              <li className="flex gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
                  <Upload className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[12px] font-bold text-pearl">
                    Upload receipt
                  </p>
                  <p className="text-[11px] text-mist">
                    Player snaps their bank-transfer receipt — you approve or
                    reject it here.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold/15 text-gold">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[12px] font-bold text-pearl">
                    Pay at venue
                  </p>
                  <p className="text-[11px] text-mist">
                    Player commits to paying in person — you mark them
                    approved once cash lands.
                  </p>
                </div>
              </li>
            </ul>
            <button
              onClick={seedSample}
              disabled={seeding}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-50"
            >
              {seeding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Create sample payment
            </button>
          </div>
        )}

        <Group
          title="Pending review"
          tone="gold"
          rows={groups.pending}
          onAction={act}
          onOpenThread={(p) =>
            setOpenThread({
              pid: p.user_id,
              name: p.profiles?.display_name ?? "Player",
            })
          }
        />
        <Group
          title="Approved"
          tone="emerald"
          rows={groups.approved}
          onAction={act}
          onOpenThread={(p) =>
            setOpenThread({
              pid: p.user_id,
              name: p.profiles?.display_name ?? "Player",
            })
          }
        />
        <Group
          title="Rejected"
          tone="muted"
          rows={groups.rejected}
          onAction={act}
          onOpenThread={(p) =>
            setOpenThread({
              pid: p.user_id,
              name: p.profiles?.display_name ?? "Player",
            })
          }
        />
      </div>

      {openThread && (
        <PaymentThreadSheet
          sessionId={sessionId}
          participantId={openThread.pid}
          name={openThread.name}
          onClose={() => setOpenThread(null)}
        />
      )}
    </div>
  );
}

function Group({
  title,
  tone,
  rows,
  onAction,
  onOpenThread,
}: {
  title: string;
  tone: "gold" | "emerald" | "muted";
  rows: any[];
  onAction: (id: string, d: "approved" | "rejected") => void;
  onOpenThread: (p: any) => void;
}) {
  if (rows.length === 0) return null;
  const accent =
    tone === "gold"
      ? "text-gold"
      : tone === "emerald"
        ? "text-emerald-glow"
        : "text-mist";
  return (
    <div>
      <h3
        className={`mb-3 text-[10px] font-bold uppercase tracking-[0.3em] ${accent}`}
      >
        {title} · {rows.length}
      </h3>
      <div className="space-y-2.5">
        {rows.map((p) => (
          <PaymentRow
            key={p.id}
            row={p}
            onAction={onAction}
            onOpenThread={() => onOpenThread(p)}
          />
        ))}
      </div>
    </div>
  );
}

function PaymentRow({
  row,
  onAction,
  onOpenThread,
}: {
  row: any;
  onAction: (id: string, d: "approved" | "rejected") => void;
  onOpenThread: () => void;
}) {
  const name = row.profiles?.display_name ?? "Player";
  const isUpload = row.method === "upload";
  return (
    <div className="rounded-2xl border border-border bg-gradient-onyx p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-core/15 text-[11px] font-bold text-emerald-glow">
          {name[0]?.toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-pearl">{name}</p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
            {isUpload ? "Receipt upload" : "Pay at venue"}
          </p>
          {row.notes && (
            <p className="mt-1 text-[12px] italic text-mist">"{row.notes}"</p>
          )}
        </div>
        {isUpload && row.receipt_url && (
          <a
            href={row.receipt_url}
            target="_blank"
            rel="noreferrer"
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-emerald-glow"
            aria-label="View receipt"
          >
            <ImageIcon className="h-4 w-4" />
          </a>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        {row.status === "pending" && (
          <>
            <button
              onClick={() => onAction(row.id, "approved")}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-emerald py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-onyx shadow-emerald-soft"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              onClick={() => onAction(row.id, "rejected")}
              className="flex items-center justify-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          </>
        )}
        <button
          onClick={onOpenThread}
          className="flex items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mist"
        >
          <MessageCircle className="h-3.5 w-3.5" /> Chat
        </button>
      </div>
    </div>
  );
}

function PaymentThreadSheet({
  sessionId,
  participantId,
  name,
  onClose,
}: {
  sessionId: string;
  participantId: string;
  name: string;
  onClose: () => void;
}) {
  const list = useServerFn(listPaymentMessages);
  const send = useServerFn(sendPaymentMessage);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; body: string } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const QUICK = [
    "Receipt approved ✅",
    "Please resend a clearer photo",
    "Amount mismatch — please check",
    "See you at the venue",
  ];

  const { data: msgs } = useQuery({
    queryKey: ["payment-thread", sessionId, participantId],
    queryFn: () =>
      list({ data: { session_id: sessionId, participant_id: participantId } }),
    refetchInterval: 5_000,
  });

  async function submit(textOverride?: string) {
    const value = (textOverride ?? body).trim();
    if (!value) return;
    setBusy(true);
    try {
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          body: value,
          reply_to: replyTo?.id,
        },
      });
      setBody("");
      setReplyTo(null);
      qc.invalidateQueries({
        queryKey: ["payment-thread", sessionId, participantId],
      });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadAndSend(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Images only");
      return;
    }
    setBusy(true);
    try {
      const ext = file.name.split(".").pop() ?? "jpg";
      const path = `${sessionId}/${participantId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage
        .from("chat-media")
        .upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const { data: signed } = await supabase.storage
        .from("chat-media")
        .createSignedUrl(path, 60 * 60 * 24 * 365);
      if (!signed?.signedUrl) throw new Error("Could not sign upload");
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          media_url: signed.signedUrl,
          kind: "image",
          reply_to: replyTo?.id,
        },
      });
      setReplyTo(null);
      qc.invalidateQueries({
        queryKey: ["payment-thread", sessionId, participantId],
      });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map<string, any>(((msgs as any[]) ?? []).map((m) => [m.id, m]));

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ y: 50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="flex h-[85vh] w-full max-w-md flex-col rounded-t-3xl border-t border-border bg-card sm:h-[75vh] sm:rounded-3xl sm:border"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
              Payment thread
            </p>
            <h3 className="font-display text-base font-bold text-pearl">
              {name}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full bg-background text-mist"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {((msgs as any[]) ?? []).length === 0 && (
            <p className="py-8 text-center text-[12px] text-mist">
              No messages yet. Use a quick reply below to start.
            </p>
          )}
          {((msgs as any[]) ?? []).map((m) => {
            const parent = m.reply_to ? byId.get(m.reply_to) : null;
            return (
              <div
                key={m.id}
                className="rounded-2xl border border-border bg-background p-3 text-sm text-pearl"
              >
                <div className="flex items-center justify-between">
                  <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  <button
                    onClick={() =>
                      setReplyTo({ id: m.id, body: m.body ?? "Image" })
                    }
                    className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
                  >
                    Reply
                  </button>
                </div>
                {parent && (
                  <div className="mt-1 rounded-lg border-l-2 border-emerald-core/60 bg-black/30 px-2 py-1 text-[11px] italic text-mist">
                    {parent.body ?? "Image"}
                  </div>
                )}
                {m.kind === "image" && m.media_url && (
                  <img
                    src={m.media_url}
                    alt="Attachment"
                    className="mt-2 max-h-60 w-full rounded-xl object-cover"
                  />
                )}
                {m.body && <p className="mt-1">{m.body}</p>}
              </div>
            );
          })}
        </div>

        <div className="border-t border-border px-4 pt-2">
          <div className="flex gap-1.5 overflow-x-auto pb-2">
            {QUICK.map((q) => (
              <button
                key={q}
                onClick={() => submit(q)}
                className="shrink-0 rounded-full border border-border bg-background px-3 py-1.5 text-[11px] text-mist hover:border-emerald-core/40 hover:text-emerald-glow"
              >
                {q}
              </button>
            ))}
          </div>

          {replyTo && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border-l-2 border-emerald-core bg-background px-3 py-1.5">
              <p className="flex-1 truncate text-[11px] italic text-mist">
                Replying: {replyTo.body}
              </p>
              <button
                onClick={() => setReplyTo(null)}
                className="text-mist"
                aria-label="Cancel reply"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex gap-2 pb-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadAndSend(f);
                e.currentTarget.value = "";
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-background text-mist disabled:opacity-50"
              aria-label="Attach image"
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Message…"
              className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />
            <button
              onClick={() => submit()}
              disabled={busy || !body.trim()}
              className="grid h-10 w-10 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
