import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { useI18n } from "@/lib/i18n";
import { SUPPORT_QUICK_ACTIONS } from "@/lib/support-quick-actions";

type Msg = {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_role: "user" | "admin";
  body: string;
  created_at: string;
};

type Thread = {
  id: string;
  user_id: string;
  user_typing_at: string | null;
  admin_typing_at: string | null;
  user_unread_count: number;
  admin_unread_count: number;
};

interface Props {
  /** When provided (admin mode), opens that specific thread. Otherwise opens or creates the current user's thread. */
  threadId?: string;
  /** Caller's role in this conversation. */
  asRole: "user" | "admin";
  /**
   * T-014-041 — context carried from the PDP into the opening message.
   *
   * These are HINTS for the thread body, never ownership proof. The server
   * re-checks any order the user claims; the client must never treat a slug or
   * id from the URL as an entitlement (T-014-042 negative control).
   */
  contextProductSlug?: string | null;
  contextOrderId?: string | null;
  subjectLabel?: string | null;
  /**
   * Phase E Task 4 — composer prefill for a RETURNING customer. `SupportChat`
   * only prefixes order context onto the FIRST message of an EMPTY thread,
   * and this app enforces one thread per user, so a returning customer's
   * `?order=` context was silently dropped. When the thread already has
   * messages AND the composer is still empty, seed it with this text (once —
   * never clobber what the customer typed).
   */
  composerPrefill?: string | null;
}

/**
 * T-014-045 — privacy-safe preview redaction.
 *
 * ALLOW-LIST based, not deny-list: anything that looks like a credential is
 * replaced wholesale rather than trying to enumerate every secret format. A
 * support message can contain anything a frightened customer types, so the
 * preview never echoes raw body text at all — it summarises.
 *
 * The redactor is exported for unit testing with adversarial bodies.
 */
const CREDENTIAL_SHAPED = [
  /\b\d{6}\b/g, // OTP-shaped (6 digits)
  /\b\d{3}[-\s]?\d{3}[-\s]?\d{4}\b/g, // phone-shaped
  /\b\d{13,19}\b/g, // card-shaped PAN
  /\b(?:cvv|cvc|otp|pin|password|passcode)\b\s*[:=]?\s*\S+/gi, // labelled secrets
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // email
];

/** Returns true when the body looks like it contains a credential. */
export function bodyLooksSensitive(body: string): boolean {
  return CREDENTIAL_SHAPED.some((re) => {
    re.lastIndex = 0;
    return re.test(body);
  });
}

/**
 * Builds the notification preview. Never returns body content: a fixed,
 * localised-safe summary. This is deliberately conservative — the requirement
 * is that no sensitive content reaches a push or email, and the only way to
 * guarantee that is to not carry the body at all.
 */
export function supportPreview(kind: "user" | "admin", looksSensitive: boolean): string {
  if (kind === "user") {
    return looksSensitive
      ? "New support message (may contain sensitive details — open in app)"
      : "New support message from a customer";
  }
  return looksSensitive
    ? "ILWIR Support replied (open in app)"
    : "ILWIR Support replied to your message";
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function SupportChat(props: Props) {
  const uidMaybe = useUserId();
  // Identity/role/thread changes start a fresh conversation state. Context-only
  // changes keep the mounted composer and its explicit authored ownership.
  const scopeKey = JSON.stringify([props.asRole, uidMaybe === undefined ? "hydrating" : uidMaybe, props.threadId ?? null]);
  return <SupportChatConversation key={scopeKey} {...props} uidMaybe={uidMaybe} />;
}

function SupportChatConversation({
  threadId: threadIdProp,
  asRole,
  contextProductSlug,
  contextOrderId,
  subjectLabel,
  composerPrefill,
  uidMaybe,
}: Props & { uidMaybe: string | null | undefined }) {
  const meId = uidMaybe ?? null;
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  /**
   * Phase E Task 4 — colleague admin display names, ADMIN view only.
   * Resolved with a separate lookup over the distinct admin sender_ids —
   * never a profiles join on the shared messages query (customers can read
   * profiles.display_name, so a join would leak staff names to customers).
   */
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * I2 — explicit draft ownership. Once the customer types, clears, sends or
   * picks a quick action, the composer text is THEIRS: a later order/topic
   * context change must never overwrite it. Until then the text is a generated
   * suggestion the contact route may update or withdraw.
   */
  const authoredRef = useRef(false);
  /**
   * I3 — staff-name lookup scope. The requested/failed sets and the generation
   * counter are reset whenever the thread, viewer identity or role changes, so
   * a reply that lands after the switch can neither populate the new scope nor
   * log a stale failure.
   */
  const staffScopeRef = useRef({
    key: "",
    generation: 0,
    requested: new Set<string>(),
    failed: new Set<string>(),
  });
  /** An in-flight lookup that settles after unmount must stay silent. */
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const { t: translate } = useI18n();

  // Bootstrap: ensure thread + load messages
  useEffect(() => {
    if (uidMaybe === undefined) return; // auth still hydrating
    let cancel = false;
    (async () => {
      setLoading(true);
      setError(null);
      const uid = meId;
      if (!uid) {
        setError("Please sign in to contact support.");
        setLoading(false);
        return;
      }

      let tid = threadIdProp ?? null;
      let t: Thread | null = null;

      if (tid) {
        const { data } = await supabase
          .from("support_threads")
          .select("*")
          .eq("id", tid)
          .maybeSingle();
        t = (data as Thread) ?? null;
      } else if (asRole === "user") {
        // T-014-041: the USER path is a direct RLS-gated read-or-insert.
        //
        // NOT `open_or_reuse_support_thread` — that RPC is admin/moderator-only
        // and RAISEs 42501 for a normal authenticated user (verified in
        // migration 20260702212750). Calling it here would break support for
        // every customer, which is the opposite of this wave's purpose.
        //
        // One-thread-per-user is enforced by the table's `user_id UNIQUE`, so
        // the insert is idempotent under concurrency: a racing second insert
        // loses to the constraint and we re-read the winner.
        const { data: existing } = await supabase
          .from("support_threads")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();
        if (existing) {
          t = existing as Thread;
        } else {
          const { data: created, error: insErr } = await supabase
            .from("support_threads")
            .insert({ user_id: uid })
            .select("*")
            .single();
          if (insErr) {
            // A lost race on UNIQUE(user_id) is not an error — re-read.
            const { data: raced } = await supabase
              .from("support_threads")
              .select("*")
              .eq("user_id", uid)
              .maybeSingle();
            if (raced) {
              t = raced as Thread;
            } else {
              setError(insErr.message);
              setLoading(false);
              return;
            }
          } else {
            t = created as Thread;
          }
        }
        tid = t!.id;
      } else {
        const { data: existing } = await supabase
          .from("support_threads")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();
        if (existing) {
          t = existing as Thread;
        } else {
          const { data: created, error: insErr } = await supabase
            .from("support_threads")
            .insert({ user_id: uid })
            .select("*")
            .single();
          if (insErr) {
            setError(insErr.message);
            setLoading(false);
            return;
          }
          t = created as Thread;
        }
        tid = t!.id;
      }

      if (cancel || !t) return;
      setThread(t);

      const { data: msgs } = await supabase
        .from("support_messages")
        .select("*")
        .eq("thread_id", t.id)
        .order("created_at", { ascending: true });
      if (cancel || !mountedRef.current) return;
      setMessages((msgs ?? []) as Msg[]);
      setLoading(false);

      // mark this side as read
      await supabase
        .from("support_threads")
        .update(asRole === "user" ? { user_unread_count: 0 } : { admin_unread_count: 0 })
        .eq("id", t.id);
    })();
    return () => {
      cancel = true;
    };
  }, [threadIdProp, asRole, uidMaybe, meId]);

  /**
   * I2 — generated context suggestion, owned separately from the bootstrap.
   *
   * The contact route can change `composerPrefill` (a different order or topic)
   * without remounting this component, so the suggestion cannot be applied
   * once inside the bootstrap effect. It is applied here, and only while the
   * customer has not authored the draft.
   *
   * An EMPTY thread keeps the existing first-message prefix contract instead
   * (see `send`), so nothing is seeded there. The admin view never receives a
   * customer suggestion.
   */
  useEffect(() => {
    if (asRole !== "user") return;
    if (loading) return;
    if (messages.length === 0) return;
    if (authoredRef.current) return;
    setText(composerPrefill ?? "");
  }, [composerPrefill, asRole, loading, messages.length]);

  /**
   * I3 — ADMIN-only colleague display names, resolved from the CURRENT sender
   * set rather than once at bootstrap, so a colleague whose first reply arrives
   * over realtime is named too.
   *
   * The shared messages query stays a bare `support_messages` select: this is a
   * separate profiles lookup that only the admin view performs. Each distinct
   * sender is requested at most once per scope (pending senders are not
   * requeued, and a nameless or failed sender is never retried on every
   * message). A failed lookup logs one fixed, PII-free diagnostic and keeps the
   * safe generic label. Customer view: no lookup at all.
   */
  useEffect(() => {
    const key = `${asRole}|${meId ?? ""}|${threadIdProp ?? ""}`;
    const scope = staffScopeRef.current;
    if (scope.key !== key) {
      staffScopeRef.current = {
        key,
        generation: scope.generation + 1,
        requested: new Set<string>(),
        failed: new Set<string>(),
      };
      // A role or identity switch must not keep privileged names on screen.
      setStaffNames({});
    }
    if (asRole !== "admin") return;
    const current = staffScopeRef.current;
    const unknown = Array.from(
      new Set(
        messages
          .filter((m) => m.sender_role === "admin" && m.sender_id !== meId)
          .map((m) => m.sender_id),
      ),
    ).filter((id) => !current.requested.has(id) && !current.failed.has(id));
    if (unknown.length === 0) return;
    for (const id of unknown) current.requested.add(id);
    const generation = current.generation;
    const isCurrent = () => mountedRef.current && staffScopeRef.current.generation === generation;
    supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", unknown)
      .then(
        ({ data, error }: any) => {
          if (!isCurrent()) return;
          if (error) {
            for (const id of unknown) current.failed.add(id);
            console.warn("Support staff names could not be loaded.");
            return;
          }
          const names: Record<string, string> = {};
          for (const row of (data ?? []) as any[]) {
            if (row?.id && row?.display_name) names[row.id] = String(row.display_name);
          }
          // Merge, never replace: an earlier overlapping lookup may still be in
          // flight and must not drop the names it already resolved.
          setStaffNames((prev) => ({ ...prev, ...names }));
        },
        () => {
          if (!isCurrent()) return;
          for (const id of unknown) current.failed.add(id);
          console.warn("Support staff names could not be loaded.");
        },
      );
  }, [messages, asRole, meId, threadIdProp]);

  // R182: support_messages/support_threads are not in the current
  // supabase_realtime publication. Do not pretend that subscribing to those
  // tables alone makes a chat live. Recipient-owned support notifications are
  // published; combine that event with a foreground interval and wake-up
  // reconciliation. Never overwrite an authored composer or cross viewer scope.
  useEffect(() => {
    if (!thread?.id || !meId) return;
    const currentThreadId = thread.id;
    let cancelled = false;
    let requestVersion = 0;
    const reconcile = async () => {
      if (cancelled || document.hidden) return;
      const version = ++requestVersion;
      const { data, error: messageError } = await supabase
        .from("support_messages")
        .select("*")
        .eq("thread_id", currentThreadId)
        .order("created_at", { ascending: true });
      if (cancelled || version !== requestVersion || messageError) return;
      const incoming = (data ?? []) as Msg[];
      setMessages((previous) => {
        const byId = new Map(previous.map((msg) => [msg.id, msg]));
        for (const msg of incoming) byId.set(msg.id, msg);
        const next = [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
        if (next.length === previous.length &&
            next.every((msg, index) => msg.id === previous[index]?.id &&
              msg.body === previous[index]?.body)) return previous;
        return next;
      });
      const { data: snapshot } = await supabase.from("support_threads")
        .select("*").eq("id", currentThreadId).maybeSingle();
      if (!cancelled && version === requestVersion && snapshot) {
        setThread(snapshot as Thread);
      }
    };
    const onResume = () => { if (!document.hidden) void reconcile(); };
    const expectedType = asRole === "admin" ? "support_message" : "support_reply";
    const ownedChannel = supabase
      .channel(`support-notifications-${currentThreadId}-${meId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications",
        filter: `user_id=eq.${meId}`,
      }, (payload) => {
        if ((payload.new as { type?: unknown } | undefined)?.type === expectedType) {
          onResume();
        }
      });
    safeSubscribe(ownedChannel);
    const poll = window.setInterval(onResume, 15_000);
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
      document.removeEventListener("visibilitychange", onResume);
      safeRemoveChannel(ownedChannel);
    };
  }, [thread?.id, meId, asRole]);

  // Existing message/thread subscriptions are kept for projects where the
  // tables are later explicitly and safely published to Realtime.
  useEffect(() => {
    if (!thread) return;
    const ch = supabase
      .channel(`support:${thread.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `thread_id=eq.${thread.id}`,
        },
        (payload) => {
          if (!mountedRef.current) return;
          const m = payload.new as Msg;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          // mark read on incoming counterparty msg
          if (
            (asRole === "user" && m.sender_role === "admin") ||
            (asRole === "admin" && m.sender_role === "user")
          ) {
            supabase
              .from("support_threads")
              .update(asRole === "user" ? { user_unread_count: 0 } : { admin_unread_count: 0 })
              .eq("id", thread.id);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "support_threads",
          filter: `id=eq.${thread.id}`,
        },
        (payload) => {
          if (mountedRef.current) setThread(payload.new as Thread);
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [thread?.id, asRole]);

  // Auto-scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, thread?.user_typing_at, thread?.admin_typing_at]);

  const counterpartyTyping = useMemo(() => {
    if (!thread) return false;
    const ts = asRole === "user" ? thread.admin_typing_at : thread.user_typing_at;
    if (!ts) return false;
    return Date.now() - new Date(ts).getTime() < 5000;
  }, [thread, asRole]);

  const pingTyping = () => {
    if (!thread) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    const field =
      asRole === "user"
        ? { user_typing_at: new Date().toISOString() }
        : { admin_typing_at: new Date().toISOString() };
    supabase.from("support_threads").update(field).eq("id", thread.id);
    typingTimerRef.current = setTimeout(() => {}, 3000);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !thread || !meId || sending) return;
    setSending(true);
    setError(null);
    // I2 — once sent, the draft is the customer's: a later context change or
    // realtime event must never reseed the composer.
    authoredRef.current = true;

    // T-014-041 — attach the PDP context to the FIRST message of a fresh
    // thread, as an explicit, honest prefix. It states what the shopper was
    // looking at; it never asserts order/payment truth the server hasn't
    // confirmed. Only sent when the thread is empty, so a long conversation
    // doesn't repeat it on every turn.
    const contextLine =
      asRole === "user" && messages.length === 0 && (contextProductSlug || contextOrderId)
        ? [
            contextProductSlug ? `[Context: product "${contextProductSlug}"]` : null,
            contextOrderId ? `[Context: order ${contextOrderId}]` : null,
          ]
            .filter(Boolean)
            .join(" ") + "\n"
        : "";
    const outgoing = `${contextLine}${body}`;

    const optimistic: Msg = {
      id: `tmp-${Date.now()}`,
      thread_id: thread.id,
      sender_id: meId,
      sender_role: asRole,
      body: outgoing,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);
    setText("");
    const { data, error: insErr } = await supabase
      .from("support_messages")
      .insert({ thread_id: thread.id, sender_id: meId, sender_role: asRole, body: outgoing })
      .select("*")
      .single();
    if (!mountedRef.current) return;
    if (insErr) {
      setMessages((p) => p.filter((m) => m.id !== optimistic.id));
      setText(body);
      setError(insErr.message);
    } else if (data) {
      setMessages((p) => p.map((m) => (m.id === optimistic.id ? (data as Msg) : m)));
    }
    setSending(false);
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (error && !thread) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
        {error}
      </div>
    );
  }

  return (
    <div className="flex h-[70dvh] flex-col overflow-hidden rounded-2xl border border-emerald-glow/20 bg-card/40 backdrop-blur-xl">
      <header className="flex items-center gap-2 border-b border-border/60 bg-black/20 px-4 py-3">
        <ShieldCheck className="h-4 w-4 text-emerald-glow" />
        <div className="flex-1">
          <p className="text-sm font-semibold text-pearl">ILWIR Support</p>
          <p className="text-[11px] text-mist">
            {counterpartyTyping ? (
              <span className="text-emerald-glow">typing…</span>
            ) : asRole === "user" ? (
              "We usually reply within a few hours"
            ) : (
              subjectLabel || `Thread #${thread!.id.slice(0, 8)}`
            )}
          </p>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <p className="py-12 text-center text-sm text-mist">
            {asRole === "user"
              ? "Send your first message — we're here to help."
              : "No messages yet."}
          </p>
        )}
        <AnimatePresence initial={false}>
          {messages.map((m) => {
            // Phase E Task 4 — alignment by SENDER, not role. Two admins in
            // one thread used to both render as "mine" for every admin viewer.
            const mine = meId != null && m.sender_id === meId;
            const colleagueAdmin = !mine && m.sender_role === "admin" && asRole === "admin";
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className={`flex ${mine ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm ${
                    mine
                      ? "bg-emerald-glow/20 text-pearl border border-emerald-glow/40"
                      : "bg-black/30 text-pearl border border-border/60"
                  }`}
                >
                  {/* A colleague admin's reply names them — in the ADMIN view
                      only. The customer side keeps presenting every staff reply
                      as "ILWIR Support" (see header): never leak a personal
                      name to a customer. Names resolve via staffNames, a
                      separate admin-only lookup — never a profiles join on the
                      shared messages query. */}
                  {colleagueAdmin && staffNames[m.sender_id] ? (
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
                      {staffNames[m.sender_id]}
                    </p>
                  ) : null}
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className="mt-1 text-right text-[10px] text-mist">{fmtTime(m.created_at)}</p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {error && (
        <div className="border-t border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Spec 014 T-014-046: nine guided quick actions, shown only while the
          conversation is empty so they never crowd an active thread. They seed
          the composer rather than sending immediately — the customer stays in
          control of what is actually sent. */}
      {asRole === "user" && messages.length === 0 && (
        <div className="border-t border-border/40 px-3 pt-3">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {SUPPORT_QUICK_ACTIONS.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  const label = translate(action.labelKey);
                  setText((prev) => (prev.trim() ? prev : label));
                  authoredRef.current = true;
                  composerRef.current?.focus();
                }}
                className="rounded-full border border-border/60 bg-card/60 px-3 py-1.5 text-xs text-pearl transition hover:border-emerald-glow/60 hover:text-emerald-glow"
              >
                {translate(action.labelKey)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="sticky bottom-0 z-10 flex items-end gap-2 border-t border-border/60 bg-black/95 p-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md">
        <textarea
          ref={composerRef}
          value={text}
          onChange={(e) => {
            // I2 — any keystroke (including clearing, or retyping the generated
            // suggestion verbatim) makes the draft authored and permanently
            // immune to context-driven reseeding.
            authoredRef.current = true;
            setText(e.target.value);
            pingTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder={asRole === "user" ? "Describe your issue…" : "Reply to user…"}
          className="max-h-32 flex-1 resize-none rounded-xl border border-border/60 bg-card/60 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-glow/60 focus:outline-none"
        />
        <button
          onClick={send}
          disabled={!text.trim() || sending}
          className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-glow text-black transition hover:scale-105 disabled:opacity-40"
          aria-label="Send"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
