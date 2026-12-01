import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ShieldAlert, MessageCircle, AlertCircle, RefreshCw, Users, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { requireAuthClient } from "@/lib/require-auth-client";
import {
  getClubChatMessages,
  sendClubChatMessage,
  deleteClubChatMessage,
  muteClubMember,
  reportClubChatMessage,
  ClubChatMessage,
} from "@/lib/club-chat.functions";
import { getClubDetail } from "@/lib/clubs.functions";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { ChatMessageComposer } from "@/components/clubs/chat/ChatMessageComposer";
import { ChatMessageActions } from "@/components/clubs/chat/ChatMessageActions";
import {
  ChatModerationModal,
  ModerationActionType,
} from "@/components/clubs/chat/ChatModerationModal";
import { cn } from "@/lib/utils";
import { useUserId } from "@/hooks/use-user-id";
import { readForSessionActor as readForActor } from "@/lib/session-query-actor";
import { BackButton } from "@/components/navigation/BackButton";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";

export const Route = createFileRoute("/clubs_/$clubId/chat")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  head: () => ({ meta: [{ title: "Club Chat — ILWIR" }] }),
  component: ClubChatPage,
});

function ClubChatSkeleton() {
  return (
    <div className="space-y-4 p-4" data-testid="chat-loading">
      {[1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className={cn(
            "flex items-start gap-3 max-w-[80%]",
            i % 2 === 0 ? "ms-auto flex-row-reverse" : ""
          )}
        >
          <div className="h-8 w-8 rounded-full bg-pearl/10 animate-pulse shrink-0" />
          <div className="space-y-1.5 flex-1">
            <div className="h-3 w-20 rounded bg-pearl/10 animate-pulse" />
            <div className="h-10 rounded-2xl bg-pearl/10 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ClubChatPage() {
  const { clubId } = Route.useParams();
  const actorId = useUserId();
  const { t } = useI18n();
  const qc = useQueryClient();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [showMemberRoles, setShowMemberRoles] = useState(false);
  useEffect(() => {
    // Reset an open private roster panel on sign-out/account switch.
    setShowMemberRoles(false);
  }, [actorId]);
  const [modModalState, setModModalState] = useState<{
    open: boolean;
    actionType: ModerationActionType;
    messageId?: string;
    targetUserId?: string;
    targetUserName?: string;
  }>({
    open: false,
    actionType: "report",
  });

  // Fetch club detail for name and authority
  const { data: clubDetail } = useQuery({
    // Both roster and authority are caller-scoped. Never reuse the same club
    // cache entry between account A and account B on a shared device.
    queryKey: ["club-detail", clubId, actorId],
    enabled: !!actorId,
    queryFn: () => {
      if (!actorId) throw new Error("Sign in required");
      return readForActor(actorId, () => getClubDetail({ data: { id: clubId } }));
    },
  });

  const isClubAdmin =
    clubDetail?.authority === "owner" || clubDetail?.authority === "admin";

  // Fetch chat messages
  const {
    data: chatData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["club-chat", clubId, actorId],
    enabled: !!actorId,
    queryFn: () => {
      if (!actorId) throw new Error("Sign in required");
      return readForActor(actorId, () => getClubChatMessages({ data: { clubId } }));
    },
    staleTime: 30_000,
  });

  // R164: Replace 10s polling with real Supabase Realtime postgres_changes delivery.
  useEffect(() => {
    if (!actorId || !clubId) return;
    const ch = supabase
      .channel(`club-chat-${clubId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "club_chat_messages",
          filter: `club_id=eq.${clubId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["club-chat", clubId, actorId] });
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [actorId, clubId, qc]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (chatData?.messages?.length) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatData?.messages?.length]);

  // Send message mutation
  const sendMutation = useMutation({
    mutationFn: (body: string) => sendClubChatMessage({ data: { clubId, body } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["club-chat", clubId, actorId] });
    },
  });

  // Moderation mutation
  const handleConfirmModeration = async ({
    actionType,
    reason,
    durationMinutes,
  }: {
    actionType: ModerationActionType;
    reason: string;
    durationMinutes?: number;
  }) => {
    if (actionType === "delete" && modModalState.messageId) {
      await deleteClubChatMessage({
        data: { clubId, messageId: modModalState.messageId, reason },
      });
    } else if (actionType === "mute" && modModalState.targetUserId) {
      await muteClubMember({
        data: {
          clubId,
          targetUserId: modModalState.targetUserId,
          durationMinutes: durationMinutes ?? 60,
          reason,
        },
      });
    } else if (actionType === "report" && modModalState.messageId) {
      await reportClubChatMessage({
        data: { clubId, messageId: modModalState.messageId, reason },
      });
    }
    void qc.invalidateQueries({ queryKey: ["club-chat", clubId, actorId] });
  };

  const handleOpenModeration = (
    action: ModerationActionType,
    info: { messageId: string; targetUserId?: string; targetUserName?: string }
  ) => {
    setModModalState({
      open: true,
      actionType: action,
      messageId: info.messageId,
      targetUserId: info.targetUserId,
      targetUserName: info.targetUserName,
    });
  };

  // Generated getClubDetail's spread type only exposes current_division,
  // though its runtime club object includes name and owner_id. Validate
  // these dynamic fields explicitly rather than trusting a cast.
  const clubRecord = clubDetail?.club as unknown as Record<string, unknown> | undefined;
  const clubName = typeof clubRecord?.name === "string" ? clubRecord.name : "Club";
  // Reuse the caller-scoped membership roster already returned by getClubDetail;
  // never create an unprivileged new member directory or assume a failed
  // members read means the club is empty.
  const rolesAvailable = clubDetail?.sections?.members === "ready";
  const members = rolesAvailable ? clubDetail.members : [];
  const ownerId = typeof clubRecord?.owner_id === "string" ? clubRecord.owner_id : null;
  const roleOf = (userId: string | null) => {
    if (!rolesAvailable || !userId) return null;
    if (userId === ownerId) return "owner";
    return members.find((member) => member.user_id === userId)?.role ?? null;
  };
  const roleLabel = (role: string) => role === "owner" ? "Owner" : role === "admin" ? "Admin" : "Member";
  const roleRank = (role: string) => role === "owner" ? 0 : role === "admin" ? 1 : 2;
  const sortedMembers = [...members].sort((a, b) =>
    roleRank(a.role) - roleRank(b.role) ||
    String(a.profiles?.display_name ?? "").localeCompare(String(b.profiles?.display_name ?? "")),
  );

  return (
    <div className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-background text-pearl" data-testid="club-chat-viewport">
      {/* A full-screen conversation owns its composer. The root layout must
          hide the fixed tab bar on /clubs/:id/chat, exactly as for session DM. */}
      <header className="z-20 shrink-0 border-b border-border/60 bg-background/95 backdrop-blur-md">
        <div className="flex min-h-[64px] items-center gap-2 px-3 sm:px-4">
          <BackButton
            fallbackTo={`/clubs/${clubId}`}
            ariaLabel="Back"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border/70 bg-card/60 text-mist transition hover:text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-bold text-pearl">{clubName}</h1>
            <p className="flex items-center gap-1.5 truncate text-xs text-mist">
              <MessageCircle className="h-3.5 w-3.5 text-emerald-glow" aria-hidden />
              Club chat
              {rolesAvailable ? <span>· {members.length} {members.length === 1 ? "member" : "members"}</span> : null}
            </p>
          </div>
          {rolesAvailable && chatData?.status === "ok" && (
            <button
              type="button"
              onClick={() => setShowMemberRoles((open) => !open)}
              aria-expanded={showMemberRoles}
              aria-controls="club-chat-members"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border/80 bg-card/60 px-3 text-xs font-semibold text-pearl transition hover:border-emerald-glow/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            >
              <Users className="h-4 w-4 text-emerald-glow" aria-hidden />
              Members
            </button>
          )}
        </div>
        <p className="border-t border-border/40 px-4 py-1.5 text-[11px] text-mist">
          {t("club.chat.retentionNotice")}
        </p>
      </header>

      {showMemberRoles && rolesAvailable && chatData?.status === "ok" && (
        <section
          id="club-chat-members"
          aria-label="Club members and roles"
          className="z-10 max-h-[min(32dvh,240px)] shrink-0 overflow-y-auto border-b border-border bg-card/80 px-4 py-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-pearl">Members · {members.length}</h2>
            <button type="button" onClick={() => setShowMemberRoles(false)}
              className="grid h-11 w-11 place-items-center rounded-full text-mist hover:text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
              aria-label="Close members list">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <ul className="space-y-1">
            {sortedMembers.map((member) => {
              const name = member.profiles?.display_name || "Club member";
              return (
                <li key={member.user_id} className="flex min-h-11 items-center gap-2.5 rounded-lg px-1.5">
                  <PlayerAvatar userId={member.user_id} avatarUrl={member.profiles?.avatar_url}
                    displayName={name} size={32} />
                  <span className="min-w-0 flex-1 truncate text-sm text-pearl">{name}</span>
                  <span className={cn("rounded-full border px-2 py-1 text-[11px] font-semibold",
                    member.role === "owner" ? "border-gold/40 bg-gold/10 text-gold" :
                    member.role === "admin" ? "border-emerald-glow/30 bg-emerald-glow/10 text-emerald-glow" :
                    "border-border bg-background text-mist")}>
                    {roleLabel(member.role)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* One flex child scrolls. Composer stays a sibling, never under global tabs. */}
      <main className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
        {!actorId || isLoading ? (
          <ClubChatSkeleton />
        ) : isError || chatData?.status === "error" ? (
          /* State 1: Failed State (query threw OR the read function reported a
             schema/backend failure via C-01's { status: "error" }. Both get a
             retry — a failed read must never render as an empty feed.) */
          <div
            className="flex flex-col items-center justify-center h-full p-8 text-center space-y-3"
            data-testid="chat-failed"
            role="alert"
          >
            <AlertCircle className="h-8 w-8 text-rose-400" />
            <h2 className="text-base font-bold text-pearl">{t("club.chat.failed")}</h2>
            <p className="text-xs text-mist max-w-xs">
              {error instanceof Error
                ? error.message
                : chatData?.status === "error"
                  ? "The chat service didn't answer (schema). Nothing was lost — try again."
                  : "Network error"}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-full bg-card border border-border px-4 py-2 text-xs font-semibold uppercase tracking-wider text-pearl hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        ) : chatData?.status === "restricted" ? (
          /* State 2: Restricted State (Non-members) */
          <div
            className="flex flex-col items-center justify-center h-full p-8 text-center space-y-4"
            data-testid="chat-restricted"
            role="alert"
          >
            <ShieldAlert className="h-10 w-10 text-gold" />
            <h2 className="text-base font-bold text-pearl">{t("club.chat.membersOnly")}</h2>
            <p className="text-xs text-mist max-w-sm">
              Connect with fellow club members, coordinate matches, and stay updated.
            </p>
            <Link
              to="/clubs/$clubId"
              params={{ clubId }}
              className="inline-flex rounded-full bg-gold px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-onyx shadow-md"
            >
              View Club Membership
            </Link>
          </div>
        ) : chatData?.status === "disabled" ? (
          /* State 3: Disabled State */
          <div
            className="flex flex-col items-center justify-center h-full p-8 text-center space-y-3"
            data-testid="chat-disabled"
            role="status"
          >
            <MessageCircle className="h-10 w-10 text-mist/80" />
            <h2 className="text-base font-bold text-pearl">{t("club.chat.disabled")}</h2>
            <Link
              to="/clubs/$clubId"
              params={{ clubId }}
              className="text-xs font-semibold text-emerald-glow hover:underline"
            >
              ← Back to club overview
            </Link>
          </div>
        ) : chatData?.messages?.length === 0 ? (
          /* State 4: Empty State */
          <div
            className="flex flex-col items-center justify-center h-full p-8 text-center space-y-2"
            data-testid="chat-empty"
          >
            <div className="grid h-12 w-12 place-items-center rounded-full bg-pearl/5 text-mist">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-semibold text-pearl">{t("club.chat.empty")}</h2>
            <p className="max-w-xs text-sm leading-relaxed text-mist">
              Share a fixture, ask a question or welcome a teammate. Messages stay within this club.
            </p>
            {chatData?.status === "ok" && (
              <p className="pt-1 text-xs font-medium text-emerald-glow">Write your first message below</p>
            )}
          </div>
        ) : (
          /* State 5: Populated Feed */
          <div className="space-y-4" data-testid="chat-feed" role="log" aria-label="Messages">
            {chatData?.messages.map((msg: ClubChatMessage) => {
              const senderName = msg.sender?.display_name ?? "Club Member";
              const senderRole = roleOf(msg.sender_id);
              const timeStr = new Date(msg.created_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={msg.id}
                  className="group flex items-start gap-2.5 max-w-[85%] sm:max-w-[70%]"
                  data-testid={`chat-message-${msg.id}`}
                >
                  <PlayerAvatar
                    userId={msg.sender_id}
                    avatarUrl={msg.sender?.avatar_url}
                    displayName={senderName}
                    size={32}
                    className="shrink-0"
                  />

                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="max-w-[160px] truncate text-xs font-semibold text-pearl">{senderName}</span>
                      {senderRole && (
                        <span className={cn("shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                          senderRole === "owner" ? "border-gold/40 bg-gold/10 text-gold" :
                          senderRole === "admin" ? "border-emerald-glow/30 bg-emerald-glow/10 text-emerald-glow" :
                          "border-border text-mist")}>
                          {roleLabel(senderRole)}
                        </span>
                      )}
                      <span className="shrink-0 text-[11px] text-mist">{timeStr}</span>
                    </div>

                    <div className="relative inline-block rounded-2xl bg-card/90 border border-border/60 px-4 py-2.5 text-sm text-pearl leading-relaxed shadow-sm">
                      <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                    </div>
                  </div>

                  <div className="self-center opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    <ChatMessageActions
                      messageId={msg.id}
                      messageBody={msg.body}
                      senderId={msg.sender_id}
                      senderName={senderName}
                      canModerate={isClubAdmin}
                      onOpenModeration={handleOpenModeration}
                    />
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Fixed Composer Footer (only active if chat is live and user is member) */}
      {chatData?.status === "ok" && (
        <footer
          className="z-10 shrink-0 border-t border-border/60 bg-background/95 px-3 pt-2 pb-3 backdrop-blur-md sm:px-4"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
        >
          <ChatMessageComposer
            onSend={async (body) => {
              await sendMutation.mutateAsync(body);
            }}
            isSending={sendMutation.isPending}
            isMuted={chatData?.isMuted}
            mutedUntil={chatData?.mutedUntil}
          />
        </footer>
      )}

      {/* Moderation confirmation modal */}
      <ChatModerationModal
        open={modModalState.open}
        onClose={() => setModModalState((prev) => ({ ...prev, open: false }))}
        actionType={modModalState.actionType}
        clubId={clubId}
        messageId={modModalState.messageId}
        targetUserId={modModalState.targetUserId}
        targetUserName={modModalState.targetUserName}
        onConfirm={handleConfirmModeration}
      />
    </div>
  );
}
