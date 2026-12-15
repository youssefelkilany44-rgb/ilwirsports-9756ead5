import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Send,
  Loader2,
  Paperclip,
  Mic,
  Smile,
  X,
  Play,
  Pause,
  Check,
  CheckCheck,
  Search,
  MoreVertical,
  Reply,
  Volume2,
  VolumeX,
  Trash2,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";

import { cn } from "@/lib/utils";
import {
  useMessageReceipts,
  useSeenObserver,
  useDmReadsQueueFlusher,
} from "@/hooks/use-message-receipts";
import { useLongPress } from "@/hooks/use-long-press";
import { playPop, isDmSoundMuted, setDmSoundMuted } from "@/lib/pop-sound";
import { formatDmDateHeader, dmDayKey, formatDmFullTimestamp } from "@/lib/dm-format";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { filterMessagesByQuery, paginateMatchesFromEnd } from "@/lib/dm-search";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { reportDmMediaFailure } from "@/lib/dm-media-logging";
import { createSignedReadUrl } from "@/lib/storage.functions";
import { useMediaUpload } from "@/hooks/use-media-upload";
import { notifyDmRecipient } from "@/lib/dm-notify.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { useUserId } from "@/hooks/use-user-id";
import { isReadThrough, latestReadCursor } from "@/lib/chat-read-cursor";

const SEARCH_PAGE_SIZE = 50;

export const Route = createFileRoute("/dm/$userId")({
  beforeLoad: async () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Direct Message — ILWIR" }] }),
  component: DmRouteComponent,
});

function DmRouteComponent() {
  const actor = useUserId();
  const { userId } = Route.useParams();
  if (!actor) return <div className="grid min-h-dvh place-items-center"><Loader2 className="animate-spin" /></div>;
  return (
    <ReportingErrorBoundary
      source="dm-chat-tab"
      fallback={({ error, reset }) => <DmChatErrorFallback error={error} reset={reset} />}
    >
      <DmPage key={`${actor}:${userId}`} />
    </ReportingErrorBoundary>
  );
}

export function DmChatErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="fixed inset-0 grid place-items-center bg-onyx px-6 text-center text-pearl">
      <div className="max-w-sm space-y-3">
        <p className="font-semibold">Chat didn’t load safely.</p>
        {/* RT-03: raw messages can carry backend internals; DEV only. */}
        {import.meta.env?.DEV ? (
          <p className="text-sm text-mist">{error.message}</p>
        ) : (
          <p className="text-sm text-mist">Please try again.</p>
        )}
        <button
          onClick={reset}
          className="rounded-full border border-gold/20 bg-card px-4 py-2 text-sm text-pearl"
        >
          Retry
        </button>
      </div>
    </div>
  );
}

type Profile = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  username: string | null;
  display_tier?: string | null;
  is_verified?: boolean | null;
};
type Msg = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string | null;
  media_url: string | null;
  media_mime: string | null;
  media_duration_ms: number | null;
  media_width: number | null;
  media_height: number | null;
  kind: string;
  created_at: string;
  deleted_at: string | null;
  reply_to_id?: string | null;
  pending?: boolean;
  failed?: boolean;
};
type Reaction = { id: string; message_id: string; user_id: string; emoji: string };

const QUICK_EMOJIS = ["❤️", "🔥", "😂", "👏", "💪", "👀"];

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function DmPage() {
  const { userId: otherId } = Route.useParams();
  const [meId, setMeId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [other, setOther] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [mediaErrors, setMediaErrors] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otherOnline, setOtherOnline] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [pickerForMsg, setPickerForMsg] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery, 200);
  const [searchPage, setSearchPage] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tooltipMsgId, setTooltipMsgId] = useState<string | null>(null);
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => isDmSoundMuted());
  // Reset pagination whenever the debounced query changes.
  useEffect(() => {
    setSearchPage(1);
  }, [debouncedQuery]);
  // Re-read per-user mute pref once we know the signed-in user.
  useEffect(() => {
    if (meId) setSoundMutedState(isDmSoundMuted(meId));
  }, [meId]);
  const lastSeenAtRef = useRef<string>("");
  const peerReadAt = useMessageReceipts(threadId, otherId);
  const { register: registerSeen } = useSeenObserver(threadId, meId, otherId);
  useDmReadsQueueFlusher();
  const prefersReducedMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingSentAtRef = useRef(0);
  const typingClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaUpload = useMediaUpload();

  // -------- Pop sound when peer's read receipt advances past my latest msg --------
  useEffect(() => {
    if (!peerReadAt || !meId) return;
    let latestOwn = "";
    for (const m of messages) {
      if (m.sender_id === meId && !m.pending && !m.failed) {
        latestOwn = latestReadCursor(latestOwn, m.created_at) ?? latestOwn;
      }
    }
    if (!latestOwn) return;
    if (isReadThrough(peerReadAt, latestOwn) && !isReadThrough(lastSeenAtRef.current, latestOwn)) {
      lastSeenAtRef.current = latestOwn;
      playPop(meId);
    }
  }, [peerReadAt, messages, meId]);

  // -------- Initial load + realtime --------
  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      const uid = getClientUserId();
      setMeId(uid);
      if (!uid) {
        setError("Please sign in");
        setLoading(false);
        return;
      }
      if (uid === otherId) {
        setError("You can't message yourself");
        setLoading(false);
        return;
      }

      const { data: prof, error: profileError } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, username, display_tier, is_verified")
        .eq("id", otherId)
        .maybeSingle();

      if (!active) return;
      if (profileError) {
        // A failed read is not a player who does not exist.
        setError("Couldn't load this player. Check your connection and try again.");
        setLoading(false);
        return;
      }
      if (!prof) {
        setError("Player not found");
        setLoading(false);
        return;
      }
      setOther(prof as Profile);

      const { data: tid, error: rpcErr } = await supabase.rpc("get_or_create_dm_thread", {
        other_user: otherId,
      });
      if (!active) return;
      if (rpcErr || !tid) {
        setError(rpcErr?.message ?? "Couldn't open conversation");
        setLoading(false);
        return;
      }
      const tIdStr = tid as unknown as string;
      setThreadId(tIdStr);

      const [msgsRes, reactRes] = await Promise.all([
        supabase
          .from("dm_messages")
          .select(
            "id, thread_id, sender_id, body, media_url, media_mime, media_duration_ms, media_width, media_height, kind, created_at, deleted_at, reply_to_id",
          )
          .eq("thread_id", tIdStr)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase.from("dm_message_reactions").select("id, message_id, user_id, emoji"),
      ]);
      if (!active) return;
      // Reverse to chronological order for display — we fetched newest-first
      // so the 50 most recent messages are always visible (the old ascending
      // query truncated the newest messages once a thread hit 200).
      const loaded = (msgsRes.data ?? []) as Msg[];
      loaded.reverse();
      setMessages(loaded);
      const msgIds = new Set(loaded.map((m) => m.id));
      setReactions(((reactRes.data ?? []) as Reaction[]).filter((r) => msgIds.has(r.message_id)));

      setLoading(false);

      // Realtime: messages, reactions, presence, typing.
      // Wrapped in try/catch + unique topic suffix so a sync throw (e.g.
      // "cannot add postgres_changes callbacks after subscribe()") cannot
      // blank the page — chat falls back to its already-loaded messages.
      try {
        const topic = `dm-${tIdStr}-${Math.random().toString(36).slice(2, 10)}`;
        const ch = supabase.channel(topic, { config: { presence: { key: uid } } });

        ch.on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "dm_messages",
            filter: `thread_id=eq.${tIdStr}`,
          },
          (payload) => {
            const m = payload.new as Msg;
            setMessages((prev) => {
              if (prev.some((x) => x.id === m.id)) return prev;
              if (uid && m.sender_id === uid) {
                const idx = prev.findIndex(
                  (x) =>
                    x.pending &&
                    x.sender_id === uid &&
                    x.kind === m.kind &&
                    (x.body ?? "") === (m.body ?? ""),
                );
                if (idx >= 0) {
                  const next = prev.slice();
                  next[idx] = { ...m, pending: false };
                  return next;
                }
              }
              return [...prev, m];
            });
          },
        );

        ch.on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "dm_messages",
            filter: `thread_id=eq.${tIdStr}`,
          },
          (payload) => {
            const m = payload.new as Msg;
            setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
          },
        );

        ch.on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "dm_message_reactions" },
          (payload) => {
            const r = payload.new as Reaction;
            setReactions((prev) => (prev.some((x) => x.id === r.id) ? prev : [...prev, r]));
          },
        );
        ch.on(
          "postgres_changes",
          { event: "DELETE", schema: "public", table: "dm_message_reactions" },
          (payload) => {
            const r = payload.old as Reaction;
            setReactions((prev) => prev.filter((x) => x.id !== r.id));
          },
        );

        ch.on("presence", { event: "sync" }, () => {
          try {
            const state = ch.presenceState() as Record<string, unknown[]>;
            setOtherOnline(Boolean(state[otherId]?.length));
          } catch {
            /* swallow */
          }
        });

        ch.on("broadcast", { event: "typing" }, (msg) => {
          const payload = msg.payload as { user_id?: string; typing?: boolean };
          if (payload.user_id === otherId) {
            setOtherTyping(Boolean(payload.typing));
          }
        });

        ch.subscribe(async (status) => {
          try {
            if (status === "SUBSCRIBED") await ch.track({ online_at: new Date().toISOString() });
          } catch {
            /* swallow */
          }
        });
        channelRef.current = ch;
      } catch {
        // Realtime setup failed — chat keeps rendering via the initial fetch.
        channelRef.current = null;
      }
    })();
    return () => {
      active = false;
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      channelRef.current = null;
      if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, [otherId]);

  // -------- Sign URLs for media messages --------
  useEffect(() => {
    const missing = messages.filter(
      (m) => m.media_url && !signedUrls[m.id] && !mediaErrors[m.id] && !m.pending,
    );
    if (!missing.length) return;
    let cancelled = false;
    (async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        missing.map(async (m) => {
          try {
            const data = await createSignedReadUrl({
              data: { bucket: "dm-media", path: m.media_url!, expiresIn: 3600 },
            });
            if (data?.signedUrl) updates[m.id] = data.signedUrl;
          } catch (e) {
            if (!cancelled) {
              setMediaErrors((prev) => ({
                ...prev,
                [m.id]: e instanceof Error ? e.message : "Couldn’t load media",
              }));
            }
            await reportDmMediaFailure({
              operation: "read",
              path: m.media_url,
              userId: meId,
              threadId,
              error: e,
            });
          }
        }),
      );
      if (!cancelled && Object.keys(updates).length)
        setSignedUrls((prev) => ({ ...prev, ...updates }));
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, signedUrls, mediaErrors, meId, threadId]);

  const retryMedia = useCallback((messageId: string) => {
    setMediaErrors((prev) => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
  }, []);

  // -------- Auto-scroll --------
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, otherTyping]);

  // -------- Typing broadcast --------
  const sendTyping = useCallback(
    (isTyping: boolean) => {
      const ch = channelRef.current;
      if (!ch || !meId) return;
      const now = Date.now();
      if (isTyping && now - typingSentAtRef.current < 1500) return;
      typingSentAtRef.current = now;
      void ch.send({
        type: "broadcast",
        event: "typing",
        payload: { user_id: meId, typing: isTyping },
      });
    },
    [meId],
  );

  function handleTextChange(v: string) {
    setText(v);
    if (v.length > 0) {
      sendTyping(true);
      if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
      typingClearTimer.current = setTimeout(() => sendTyping(false), 2500);
    } else {
      sendTyping(false);
    }
  }

  // -------- Send text --------
  async function sendText() {
    const body = text.trim();
    if (!body || !meId || !threadId || sending) return;
    setSending(true);
    sendTyping(false);
    const tempId = `temp-${crypto.randomUUID()}`;
    const replyId = replyTo?.id ?? null;
    const optimistic: Msg = {
      id: tempId,
      thread_id: threadId,
      sender_id: meId,
      body,
      media_url: null,
      media_mime: null,
      media_duration_ms: null,
      media_width: null,
      media_height: null,
      kind: "text",
      created_at: new Date().toISOString(),
      deleted_at: null,
      reply_to_id: replyId,
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    setReplyTo(null);
    const { data: inserted, error: insErr } = await supabase
      .from("dm_messages")
      .insert({ thread_id: threadId, sender_id: meId, body, kind: "text", reply_to_id: replyId })
      .select("id")
      .maybeSingle();
    setSending(false);
    if (insErr) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true, pending: false } : m)),
      );
      toast.error(insErr.message);
    } else {
      // Fire-and-forget push to recipient if they're not actively online.
      notifyDmRecipient({
        data: { thread_id: threadId, preview: body, message_id: (inserted as any)?.id ?? null },
      }).catch(() => {});
    }
  }

  // -------- Clear chat (delete own messages, hide rest locally) --------
  async function clearChat() {
    if (!meId || !threadId) return;
    if (!window.confirm("Clear this conversation? Your own messages will be permanently deleted."))
      return;
    setMenuOpen(false);
    const ownIds = messages.filter((m) => m.sender_id === meId && !m.pending).map((m) => m.id);
    setMessages([]);
    if (ownIds.length) {
      const { error } = await supabase.from("dm_messages").delete().in("id", ownIds);
      if (error) toast.error(error.message);
    }
    toast.success("Chat cleared");
  }

  function toggleSound() {
    const next = !soundMuted;
    setSoundMutedState(next);
    setDmSoundMuted(next, meId);
  }

  // -------- Upload + send media --------
  async function uploadAndSend(
    file: File,
    kind: "image" | "audio",
    extra: { duration_ms?: number; width?: number; height?: number } = {},
  ) {
    if (!meId || !threadId) return;
    const ext = file.name.split(".").pop() || (kind === "image" ? "jpg" : "webm");
    const path = `${threadId}/${meId}/${crypto.randomUUID()}.${ext}`;
    const tempId = `temp-${crypto.randomUUID()}`;
    const previewUrl = URL.createObjectURL(file);
    setSignedUrls((prev) => ({ ...prev, [tempId]: previewUrl }));
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        thread_id: threadId,
        sender_id: meId,
        body: null,
        media_url: path,
        media_mime: file.type,
        media_duration_ms: extra.duration_ms ?? null,
        media_width: extra.width ?? null,
        media_height: extra.height ?? null,
        kind,
        created_at: new Date().toISOString(),
        deleted_at: null,
        pending: true,
      },
    ]);

    try {
      await mediaUpload.upload({ bucket: "dm-media", path, file, upsert: false });
    } catch (e) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true, pending: false } : m)),
      );
      await reportDmMediaFailure({ operation: "upload", path, userId: meId, threadId, error: e });
      toast.error(e instanceof Error ? e.message : "Upload failed");
      return;
    }
    const { data: insertedMedia, error: insErr } = await supabase
      .from("dm_messages")
      .insert({
        thread_id: threadId,
        sender_id: meId,
        kind,
        media_url: path,
        media_mime: file.type,
        media_duration_ms: extra.duration_ms ?? null,
        media_width: extra.width ?? null,
        media_height: extra.height ?? null,
      })
      .select("id")
      .maybeSingle();
    if (insErr) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true, pending: false } : m)),
      );
      toast.error(insErr.message);
    } else {
      notifyDmRecipient({
        data: {
          thread_id: threadId,
          preview: kind === "image" ? "📷 Photo" : "🎙 Voice message",
          message_id: (insertedMedia as any)?.id ?? null,
        },
      }).catch(() => {});
    }
  }

  async function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image too large (max 10MB)");
      return;
    }
    const dims = await new Promise<{ width: number; height: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.width, height: img.height });
      img.onerror = () => resolve({ width: 0, height: 0 });
      img.src = URL.createObjectURL(file);
    });
    await uploadAndSend(file, "image", dims);
  }

  // -------- Voice recording --------
  async function startRecord() {
    if (recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recordChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) recordChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Date.now() - recordStartRef.current;
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(recordChunksRef.current, { type });
        if (blob.size > 50) {
          const file = new File([blob], `voice-${Date.now()}.webm`, { type });
          await uploadAndSend(file, "audio", { duration_ms: duration });
        }
      };
      rec.start();
      recorderRef.current = rec;
      recordStartRef.current = Date.now();
      setRecordMs(0);
      setRecording(true);
      recordTimerRef.current = setInterval(
        () => setRecordMs(Date.now() - recordStartRef.current),
        100,
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Mic blocked");
    }
  }
  function stopRecord(cancel = false) {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      if (cancel) rec.ondataavailable = null;
      try {
        rec.stop();
      } catch {
        /* noop */
      }
    }
    recorderRef.current = null;
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
    setRecordMs(0);
  }

  // -------- Reactions --------
  const reactionsByMsg = useMemo(() => {
    const map = new Map<string, Reaction[]>();
    for (const r of reactions) {
      const arr = map.get(r.message_id) ?? [];
      arr.push(r);
      map.set(r.message_id, arr);
    }
    return map;
  }, [reactions]);

  async function toggleReaction(messageId: string, emoji: string) {
    if (!meId) return;
    const existing = reactions.find(
      (r) => r.message_id === messageId && r.user_id === meId && r.emoji === emoji,
    );
    if (existing) {
      setReactions((prev) => prev.filter((r) => r.id !== existing.id));
      const { error: e } = await supabase
        .from("dm_message_reactions")
        .delete()
        .eq("id", existing.id);
      if (e) {
        console.error("[dm-reactions] delete failed", {
          messageId,
          emoji,
          code: e.code,
          details: e.details,
          hint: e.hint,
          message: e.message,
        });
        const isRls = e.code === "42501" || /row-level security/i.test(e.message);
        toast.error(
          isRls
            ? "You don't have permission to remove this reaction."
            : e.message || "Couldn't remove reaction",
        );
        setReactions((prev) =>
          prev.some((r) => r.id === existing.id) ? prev : [...prev, existing],
        );
      }
    } else {
      const tempId = `temp-${crypto.randomUUID()}`;
      setReactions((prev) => [
        ...prev,
        { id: tempId, message_id: messageId, user_id: meId, emoji },
      ]);
      const payload = { message_id: messageId, user_id: meId, emoji };
      const { data, error: e } = await supabase
        .from("dm_message_reactions")
        .insert(payload)
        .select("id, message_id, user_id, emoji")
        .maybeSingle();
      if (e || !data) {
        setReactions((prev) => prev.filter((r) => r.id !== tempId));
        if (e) {
          console.error("[dm-reactions] insert failed", {
            payload,
            code: e.code,
            details: e.details,
            hint: e.hint,
            message: e.message,
          });
          const isRls = e.code === "42501" || /row-level security/i.test(e.message);
          toast.error(
            isRls
              ? "You don't have permission to react in this conversation."
              : e.message || "Couldn't add reaction",
          );
        }
      } else {
        setReactions((prev) => prev.map((r) => (r.id === tempId ? (data as Reaction) : r)));
      }
    }
    setPickerForMsg(null);
  }

  const otherName = other?.display_name ?? "Player";

  return (
    <div className="fixed inset-0 flex flex-col bg-onyx text-pearl">
      {/* Header */}
      <header className="flex items-center gap-2 border-b border-gold/15 bg-onyx/95 px-3 py-2.5 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <BackButton fallbackTo="/chats" />
        {other && (
          <Link
            to="/u/$handle"
            params={{ handle: other.username ?? other.id.slice(0, 8) }}
            className="flex flex-1 items-center gap-3 truncate"
          >
            <div className="relative">
              <AvatarTier
                userId={other.id}
                avatarUrl={other.avatar_url}
                displayName={otherName}
                tier={asDisplayTier(other.display_tier)}
                size={36}
                noOpen
              />
              {otherOnline && (
                <span
                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-onyx bg-emerald-core"
                  aria-label="Online"
                />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm">
                <TierName
                  name={otherName}
                  tier={other.display_tier}
                  fallbackColor="text-pearl"
                  verified={!!other.is_verified}
                />
              </p>
              <p className="truncate text-[11px] text-mist">
                {otherTyping ? "typing…" : otherOnline ? "Online now" : "Direct message"}
              </p>
            </div>
          </Link>
        )}
        <button
          type="button"
          onClick={() => {
            setSearchOpen((v) => !v);
            if (searchOpen) setSearchQuery("");
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
          aria-label="Search messages"
        >
          <Search className="h-5 w-5" />
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
            aria-label="More options"
            aria-expanded={menuOpen}
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          {menuOpen && (
            <>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-xl border border-gold/20 bg-card text-sm shadow-lg">
                <button
                  type="button"
                  onClick={toggleSound}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-pearl hover:bg-onyx/60"
                >
                  {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  {soundMuted ? "Unmute receipts" : "Mute receipts"}
                </button>
                <button
                  type="button"
                  onClick={clearChat}
                  className="flex w-full items-center gap-2 border-t border-gold/15 px-3 py-2.5 text-left text-red-300 hover:bg-onyx/60"
                >
                  <Trash2 className="h-4 w-4" /> Clear chat
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Search bar */}
      {searchOpen && (
        <div className="border-b border-gold/15 bg-onyx/95 px-3 py-2">
          <div className="flex items-center gap-2 rounded-full border border-gold/20 bg-card px-3 py-1.5">
            <Search className="h-4 w-4 text-mist" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages…"
              className="flex-1 bg-transparent text-[13px] text-pearl placeholder:text-mist focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-mist hover:text-pearl"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-mist" />
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-mist">
          {error}
        </div>
      ) : (
        <>
          <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-4">
            {messages.length === 0 && (
              <p className="mt-8 text-center text-[12px] text-mist">
                Say salaam — this is the start of your conversation with {otherName}.
              </p>
            )}
            {(() => {
              let lastOwnId: string | null = null;
              for (const mm of messages) {
                if (mm.sender_id === meId && !mm.pending && !mm.failed) lastOwnId = mm.id;
              }
              const messagesById = new Map(messages.map((mm) => [mm.id, mm]));
              const q = debouncedQuery.trim();
              const allMatches = filterMessagesByQuery(messages, q);
              if (q && allMatches.length === 0) {
                return (
                  <p className="mt-8 text-center text-[12px] text-mist">
                    No messages match "{searchQuery}".
                  </p>
                );
              }
              const { visible, hasMore, remaining } = q
                ? paginateMatchesFromEnd(allMatches, searchPage, SEARCH_PAGE_SIZE)
                : { visible: allMatches, hasMore: false, remaining: 0 };
              let lastDay = "";
              const nodes: React.ReactNode[] = [];
              for (const m of visible) {
                const day = dmDayKey(m.created_at);
                if (day !== lastDay) {
                  lastDay = day;
                  nodes.push(
                    <div key={`day-${day}`} className="sticky top-0 z-[1] my-2 flex justify-center">
                      <span className="rounded-full border border-gold/15 bg-onyx/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist backdrop-blur-sm">
                        {formatDmDateHeader(m.created_at)}
                      </span>
                    </div>,
                  );
                }
                const mine = m.sender_id === meId;
                const seen =
                  mine && !m.pending && !m.failed && isReadThrough(peerReadAt, m.created_at);
                const status: "sending" | "failed" | "sent" | "seen" = m.pending
                  ? "sending"
                  : m.failed
                    ? "failed"
                    : seen
                      ? "seen"
                      : "sent";
                const showReceipt = mine && m.id === lastOwnId;
                const parent = m.reply_to_id ? (messagesById.get(m.reply_to_id) ?? null) : null;

                const mReacts = reactionsByMsg.get(m.id) ?? [];
                const grouped = new Map<string, { count: number; mine: boolean }>();
                for (const r of mReacts) {
                  const cur = grouped.get(r.emoji) ?? { count: 0, mine: false };
                  cur.count += 1;
                  if (r.user_id === meId) cur.mine = true;
                  grouped.set(r.emoji, cur);
                }
                nodes.push(
                  <div
                    key={m.id}
                    ref={(el) => {
                      registerSeen(el, { ...m, eligible: !mine && !m.pending && !m.failed && !m.deleted_at && m.sender_id === otherId });
                    }}
                    className={cn("group flex flex-col", mine ? "items-end" : "items-start")}
                  >
                    <div className="relative flex items-center gap-1.5">
                      {mine && (
                        <>
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            className="opacity-0 transition group-hover:opacity-100 h-7 w-7 inline-flex items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
                            aria-label="Reply"
                          >
                            <Reply className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPickerForMsg(pickerForMsg === m.id ? null : m.id)}
                            className="opacity-0 transition group-hover:opacity-100 h-7 w-7 inline-flex items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
                            aria-label="React"
                          >
                            <Smile className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      <MessageBubble
                        msg={m}
                        mine={mine}
                        signedUrl={signedUrls[m.id]}
                        mediaError={mediaErrors[m.id]}
                        onRetryMedia={() => retryMedia(m.id)}
                        parent={parent}
                        tooltipOpen={tooltipMsgId === m.id}
                        onLongPress={() => setTooltipMsgId(tooltipMsgId === m.id ? null : m.id)}
                      />
                      {!mine && (
                        <>
                          <button
                            type="button"
                            onClick={() => setPickerForMsg(pickerForMsg === m.id ? null : m.id)}
                            className="opacity-0 transition group-hover:opacity-100 h-7 w-7 inline-flex items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
                            aria-label="React"
                          >
                            <Smile className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            className="opacity-0 transition group-hover:opacity-100 h-7 w-7 inline-flex items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card"
                            aria-label="Reply"
                          >
                            <Reply className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                    {pickerForMsg === m.id && (
                      <div
                        className={cn(
                          "mt-1 flex gap-1 rounded-full border border-gold/20 bg-card px-2 py-1 shadow-lg",
                          mine ? "self-end" : "self-start",
                        )}
                      >
                        {QUICK_EMOJIS.map((e) => (
                          <button
                            key={e}
                            onClick={() => toggleReaction(m.id, e)}
                            className="text-base leading-none px-1.5 py-0.5 rounded-full hover:bg-onyx/60 active:scale-95 transition"
                          >
                            {e}
                          </button>
                        ))}
                        <button
                          onClick={() => setPickerForMsg(null)}
                          className="text-mist px-1.5"
                          aria-label="Close"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {grouped.size > 0 && (
                      <div
                        className={cn(
                          "mt-1 flex flex-wrap gap-1",
                          mine ? "self-end" : "self-start",
                        )}
                      >
                        {Array.from(grouped.entries()).map(([emoji, info]) => (
                          <button
                            key={emoji}
                            onClick={() => toggleReaction(m.id, emoji)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition active:scale-95",
                              info.mine
                                ? "border-emerald-core/60 bg-emerald-core/15 text-pearl"
                                : "border-gold/20 bg-card text-mist hover:text-pearl",
                            )}
                          >
                            <span>{emoji}</span>
                            <span className="tabular-nums">{info.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {showReceipt && (
                      <ReadReceipt status={status} reducedMotion={!!prefersReducedMotion} />
                    )}
                  </div>,
                );
              }
              if (hasMore) {
                nodes.unshift(
                  <div key="load-more-search" className="flex justify-center py-2">
                    <button
                      type="button"
                      onClick={() => setSearchPage((p) => p + 1)}
                      className="rounded-full border border-gold/20 bg-card px-3 py-1 text-[11px] text-mist hover:text-pearl"
                    >
                      Load earlier matches ({remaining} more)
                    </button>
                  </div>,
                );
              }
              return nodes;
            })()}
            {otherTyping && (
              <div className="flex items-center gap-1.5 pl-1 text-[11px] text-mist">
                <span className="inline-flex gap-0.5">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-mist animate-bounce"
                    style={{ animationDelay: "0ms" }}
                  />
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-mist animate-bounce"
                    style={{ animationDelay: "120ms" }}
                  />
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-mist animate-bounce"
                    style={{ animationDelay: "240ms" }}
                  />
                </span>
                {otherName} is typing…
              </div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendText();
            }}
            className="sticky bottom-0 z-10 border-t border-gold/15 bg-onyx/95 px-3 py-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md"
          >
            {replyTo && (
              <div className="mb-2 flex items-start gap-2 rounded-xl border-l-2 border-emerald-core bg-card/80 px-3 py-2">
                <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-glow">
                    Replying to {replyTo.sender_id === meId ? "yourself" : otherName}
                  </p>
                  <p className="truncate text-[12px] text-mist">
                    {replyTo.body ??
                      (replyTo.kind === "image"
                        ? "Photo"
                        : replyTo.kind === "audio"
                          ? "Voice message"
                          : "Message")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-mist hover:text-pearl"
                  aria-label="Cancel reply"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {recording ? (
              <div className="flex items-center gap-3 rounded-2xl border border-red-500/40 bg-card px-3 py-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                </span>
                <span className="flex-1 text-sm text-pearl tabular-nums">
                  Recording • {fmtDuration(recordMs)}
                </span>
                <button
                  type="button"
                  onClick={() => stopRecord(true)}
                  className="rounded-full px-3 py-1 text-xs text-mist hover:text-pearl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => stopRecord(false)}
                  className="rounded-full bg-gradient-to-br from-emerald-core to-emerald-glow px-3 py-1.5 text-xs font-semibold text-onyx active:scale-95"
                >
                  Send
                </button>
              </div>
            ) : (
              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onPickImage}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-mist hover:text-pearl hover:bg-card transition"
                  aria-label="Attach image"
                >
                  <Paperclip className="h-5 w-5" />
                </button>
                <textarea
                  value={text}
                  onChange={(e) => handleTextChange(e.target.value)}
                  onBlur={() => sendTyping(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendText();
                    }
                  }}
                  rows={1}
                  placeholder={`Message ${otherName}`}
                  className="max-h-32 flex-1 resize-none rounded-2xl border border-gold/15 bg-card px-4 py-2.5 text-[14px] text-pearl placeholder:text-mist focus:border-emerald-core/60 focus:outline-none"
                />
                {text.trim().length > 0 ? (
                  <button
                    type="submit"
                    disabled={sending}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-emerald-core to-emerald-glow text-onyx transition active:scale-95 disabled:opacity-50"
                    aria-label="Send"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startRecord}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-card text-pearl border border-gold/20 hover:border-emerald-core/60 transition active:scale-95"
                    aria-label="Record voice"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );
}

function MessageBubble({
  msg,
  mine,
  signedUrl,
  mediaError,
  onRetryMedia,
  parent,
  tooltipOpen,
  onLongPress,
}: {
  msg: Msg;
  mine: boolean;
  signedUrl?: string;
  mediaError?: string;
  onRetryMedia?: () => void;
  parent?: Msg | null;
  tooltipOpen?: boolean;
  onLongPress?: () => void;
}) {
  const lp = useLongPress({ onLongPress: () => onLongPress?.() });
  if (msg.deleted_at) {
    return (
      <div
        className={cn(
          "max-w-[78%] rounded-2xl px-3.5 py-2 text-[13px] italic shadow-sm bg-card text-mist",
          mine ? "rounded-br-md" : "rounded-bl-md",
        )}
      >
        Message deleted
      </div>
    );
  }
  const base = cn(
    "max-w-[78%] shadow-sm overflow-hidden relative select-none",
    mine
      ? "rounded-2xl rounded-br-md bg-emerald-core text-onyx"
      : "rounded-2xl rounded-bl-md bg-card text-pearl",
    msg.pending && "opacity-70",
    msg.failed && "border border-red-500/60",
  );

  const tooltip = tooltipOpen ? (
    <AnimatePresence>
      <motion.span
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        transition={{ duration: 0.15 }}
        className={cn(
          "pointer-events-none absolute -top-7 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-gold/20 bg-onyx/95 px-2.5 py-1 text-[10px] text-pearl shadow-lg",
        )}
      >
        {formatDmFullTimestamp(msg.created_at)}
      </motion.span>
    </AnimatePresence>
  ) : null;

  const replyHeader = parent ? (
    <div
      className={cn(
        "mb-1 truncate border-l-2 px-2 py-1 text-[11px]",
        mine
          ? "border-onyx/40 bg-onyx/10 text-onyx/80"
          : "border-emerald-core/60 bg-onyx/40 text-mist",
      )}
    >
      <span className="font-semibold mr-1">↳</span>
      {parent.body ??
        (parent.kind === "image" ? "Photo" : parent.kind === "audio" ? "Voice message" : "Message")}
    </div>
  ) : null;

  if ((msg.kind === "image" || msg.kind === "audio") && mediaError) {
    return (
      <div className={cn(base, "px-3.5 py-2 text-[13px]")} {...lp}>
        {tooltip}
        {replyHeader}
        <p className="font-semibold">Media couldn’t load.</p>
        <p className="mt-0.5 text-[11px] opacity-80">{mediaError}</p>
        <button
          type="button"
          onClick={onRetryMedia}
          className="mt-2 rounded-full border border-current/25 px-3 py-1 text-[11px] font-semibold active:scale-95"
        >
          Retry media
        </button>
      </div>
    );
  }

  if (msg.kind === "image" && signedUrl) {
    const aspect = msg.media_width && msg.media_height ? msg.media_width / msg.media_height : 1;
    return (
      <div className={cn(base, "p-1")} style={{ width: 240 }} {...lp}>
        {tooltip}
        {replyHeader}
        <img
          src={signedUrl}
          alt="Photo"
          loading="lazy"
          className="block w-full rounded-xl object-cover"
          style={{ aspectRatio: aspect }}
        />
        {msg.failed && <p className="px-2 py-1 text-[10px] uppercase tracking-wider">Failed</p>}
      </div>
    );
  }

  if (msg.kind === "audio" && signedUrl) {
    return (
      <div className={cn(base, "px-2 py-2")} {...lp}>
        {tooltip}
        {replyHeader}
        <VoicePlayer src={signedUrl} durationMs={msg.media_duration_ms ?? 0} mine={mine} />
        {msg.failed && <p className="mt-1 text-[10px] uppercase tracking-wider">Failed</p>}
      </div>
    );
  }

  // Loading/pending media
  if ((msg.kind === "image" || msg.kind === "audio") && !signedUrl) {
    return (
      <div className={cn(base, "px-3.5 py-2 text-[13px] flex items-center gap-2")} {...lp}>
        {tooltip}
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  return (
    <div
      className={cn(
        base,
        "px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap break-words",
      )}
      {...lp}
    >
      {tooltip}
      {replyHeader}
      {msg.body}
      {msg.failed && <p className="mt-1 text-[10px] uppercase tracking-wider">Failed</p>}
    </div>
  );
}

function VoicePlayer({
  src,
  durationMs,
  mine,
}: {
  src: string;
  durationMs: number;
  mine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [actualMs, setActualMs] = useState(durationMs);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    const onEnd = () => {
      setPlaying(false);
      setProgress(0);
      a.currentTime = 0;
    };
    const onMeta = () => {
      if (a.duration && Number.isFinite(a.duration)) setActualMs(a.duration * 1000);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    a.addEventListener("loadedmetadata", onMeta);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("loadedmetadata", onMeta);
    };
  }, []);

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      void a.play();
      setPlaying(true);
    }
  }

  const bars = 22;
  return (
    <div className="flex items-center gap-2.5 min-w-[180px]">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          mine ? "bg-onyx/20 text-onyx" : "bg-emerald-core text-onyx",
        )}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-[1px]" />
        )}
      </button>
      <div className="flex flex-1 items-center gap-[2px]">
        {Array.from({ length: bars }).map((_, i) => {
          const active = i / bars <= progress;
          const h = 6 + ((i * 7) % 11);
          return (
            <span
              key={i}
              className={cn(
                "w-[2px] rounded-full transition-colors",
                mine
                  ? active
                    ? "bg-onyx"
                    : "bg-onyx/30"
                  : active
                    ? "bg-emerald-core"
                    : "bg-mist/40",
              )}
              style={{ height: h }}
            />
          );
        })}
      </div>
      <span
        className={cn("text-[11px] tabular-nums shrink-0", mine ? "text-onyx/80" : "text-mist")}
      >
        {fmtDuration(actualMs)}
      </span>
    </div>
  );
}

function ReadReceipt({
  status,
  reducedMotion,
}: {
  status: "sending" | "failed" | "sent" | "seen";
  reducedMotion: boolean;
}) {
  if (status === "sending") {
    return (
      <span className="mt-0.5 inline-flex items-center gap-1 self-end px-1 text-[10px] text-mist">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Sending
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="mt-0.5 inline-flex items-center gap-1 self-end px-1 text-[10px] font-semibold text-red-400">
        Not delivered
      </span>
    );
  }
  if (status === "seen") {
    return (
      <motion.span
        key="seen"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="mt-0.5 inline-flex items-center gap-0.5 self-end px-1 text-[10px] font-semibold text-emerald-glow"
        aria-label="Seen"
      >
        <CheckCheck className="h-3 w-3" aria-hidden="true" /> Seen
      </motion.span>
    );
  }
  return (
    <span
      className="mt-0.5 inline-flex items-center gap-0.5 self-end px-1 text-[10px] text-mist"
      aria-label="Sent"
    >
      <Check className="h-3 w-3" aria-hidden="true" />
    </span>
  );
}
