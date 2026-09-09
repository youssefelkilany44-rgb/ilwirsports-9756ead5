import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ShieldAlert, MessageCircle, AlertCircle, RefreshCw } from "lucide-react";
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
import { ChatMessageComposer } from "@/components/clubs/chat/ChatMessageComposer";
import { ChatMessageActions } from "@/components/clubs/chat/ChatMessageActions";
import {
  ChatModerationModal,
  ModerationActionType,
} from "@/components/clubs/chat/ChatModerationModal";
import { cn } from "@/lib/utils";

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
  const { t } = useI18n();
  const qc = useQueryClient();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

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
    queryKey: ["club-detail", clubId],
    queryFn: () => getClubDetail({ data: { id: clubId } }),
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
    queryKey: ["club-chat", clubId],
    queryFn: () => getClubChatMessages({ data: { clubId } }),
    refetchInterval: 10_000, // gentle polling
  });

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
      void qc.invalidateQueries({ queryKey: ["club-chat", clubId] });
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
    void qc.invalidateQueries({ queryKey: ["club-chat", clubId] });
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

  const clubName = (clubDetail as any)?.club?.name ?? "Club";

  return (
    <div className="flex flex-col h-[100dvh] bg-background text-pearl">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border/60 bg-background/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link
            to="/clubs/$clubId"
            params={{ clubId }}
            className="grid h-9 w-9 min-h-[44px] min-w-[44px] place-items-center rounded-full border border-border/70 bg-card/60 text-mist hover:text-pearl transition"
            aria-label="Back to club"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-sm font-bold text-pearl flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4 text-emerald-glow" />
              {t("club.chat.title")}
            </h1>
            <p className="text-[11px] text-mist truncate max-w-[200px]">{clubName}</p>
          </div>
        </div>

        <span className="text-[10px] font-semibold uppercase tracking-wider text-mist/80">
          {t("club.chat.retentionNotice")}
        </span>
      </header>

      {/* Main Chat Area: Distinct 5 States */}
      <main className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {isLoading ? (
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
            <p className="text-xs text-mist max-w-xs">
              Be the first to share an update, organize a session, or welcome players.
            </p>
          </div>
        ) : (
          /* State 5: Populated Feed */
          <div className="space-y-4" data-testid="chat-feed" role="log" aria-label="Messages">
            {chatData?.messages.map((msg: ClubChatMessage) => {
              const senderName = msg.sender?.display_name ?? "Club Member";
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
                  <div className="h-8 w-8 rounded-full bg-pearl/10 border border-border/50 grid place-items-center overflow-hidden shrink-0 text-xs font-bold text-pearl">
                    {msg.sender?.avatar_url ? (
                      <img
                        src={msg.sender.avatar_url}
                        alt={senderName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      senderName.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-pearl">{senderName}</span>
                      <span className="text-[10px] text-mist">{timeStr}</span>
                    </div>

                    <div className="relative inline-block rounded-2xl bg-card/90 border border-border/60 px-4 py-2.5 text-sm text-pearl leading-relaxed shadow-sm">
                      <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                    </div>
                  </div>

                  <div className="opacity-0 group-hover:opacity-100 transition-opacity self-center">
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
          className="border-t border-border/60 bg-background/95 px-4 pt-2 pb-3 backdrop-blur-md"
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
