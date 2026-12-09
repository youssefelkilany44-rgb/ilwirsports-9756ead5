// @vitest-environment happy-dom
/**
 * 029 T031 — the chat role and error paths around a failed send.
 *
 * Covers the two ways a message can look delivered when it is not:
 *   1. a refused insert (RLS / closed chat) must stay visibly retryable and
 *      reuse the same message id on retry;
 *   2. a reconnect resync must not flip a refused message to a success state.
 * Plus the role gate: a non-participant gets the players-only screen and never
 * reaches the composer, so no insert is attempted at all.
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  playerId: "player-029-chat",
  sessionId: "session-029-chat",
  hostId: "host-029-chat",
  /** "joined" opens the composer; "left" is a signed-in non-participant. */
  participantStatus: "joined" as string,
  insertCalls: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  insertBehaviors: [] as Array<(payload: Record<string, unknown>) => Promise<unknown>>,
  persistedRows: [] as Array<Record<string, unknown>>,
  subscribe: null as null | ((status: string) => void),
  toastError: vi.fn(),
  chatRead: { register: vi.fn(), retry: vi.fn() },
  session: {
    id: "session-029-chat",
    title: "Training session",
    host_id: "host-029-chat",
    start_at: "2099-01-01T10:00:00.000Z",
    end_at: "2099-01-01T12:00:00.000Z",
    venue_name: null,
    status: "scheduled",
    chat_status: "active",
    chat_read_only: false,
    chat_locked_at: null,
    chat_archived_at: null,
    chat_ended_summary: null,
    chat_unlocked_until: null,
  },
  profile: {
    id: "player-029-chat",
    display_name: "Player",
    avatar_url: null,
    display_tier: null,
    is_verified: false,
  },
}));

function rowsFor(table: string, filters: Record<string, unknown>) {
  if (table === "sessions") return [harness.session];
  if (table === "session_participants") {
    return filters.user_id ? [{ status: harness.participantStatus }] : [{ user_id: harness.playerId }];
  }
  if (table === "profiles") return [harness.profile];
  if (table === "session_chat_messages") return harness.persistedRows;
  return [];
}

function makeChannel() {
  const channel = {
    on(_type: string, _filter: Record<string, unknown>, _callback: (payload: any) => unknown) {
      return channel;
    },
    send: vi.fn(),
  };
  return channel;
}

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ sessionId: harness.sessionId }),
  }),
  redirect: vi.fn(),
  Link: "a",
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 84,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 84,
        size: 84,
        key: index,
      })),
    measureElement: vi.fn(),
    scrollToIndex: vi.fn(),
  }),
}));

vi.mock("framer-motion", () => ({
  motion: new Proxy({}, { get: (_target, key: string) => key }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: harness.toastError, success: vi.fn() }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let filters: Record<string, unknown> = {};
      let query: any;
      query = new Proxy(
        {},
        {
          get: (_target, property: string) => {
            if (property === "then") {
              return (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
                Promise.resolve({ data: rowsFor(table, filters), error: null }).then(resolve, reject);
            }
            if (property === "maybeSingle" || property === "single") {
              return () => Promise.resolve({ data: rowsFor(table, filters)[0] ?? null, error: null });
            }
            if (property === "insert") {
              return (payload: Record<string, unknown>) => {
                harness.insertCalls.push({ table, payload });
                const behavior = harness.insertBehaviors.shift();
                return behavior ? behavior(payload) : Promise.resolve({ data: null, error: null });
              };
            }
            return (...args: unknown[]) => {
              if (property === "eq" && typeof args[0] === "string") filters[args[0]] = args[1];
              if (property === "in" && typeof args[0] === "string") filters[args[0]] = args[1];
              return query;
            };
          },
        },
      );
      return query;
    },
    channel: () => makeChannel(),
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: null }),
        createSignedUrl: async () => ({ data: { signedUrl: "https://media.example/signed" }, error: null }),
      }),
    },
  },
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (_topic: string, setup: (channel: ReturnType<typeof makeChannel>) => unknown) => {
    setup(makeChannel());
    return () => undefined;
  },
  safeSubscribe: (_channel: unknown, callback: (status: string) => void) => {
    harness.subscribe = callback;
  },
  safeRemoveChannel: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ currentUserId: async () => harness.playerId }));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => harness.playerId }));
vi.mock("@/hooks/use-motion-preference", () => ({ useMotionPreference: () => ({ reduced: true }) }));
vi.mock("@/lib/chat-system-notif-prefs", () => ({ useChatSystemNotifEnabled: () => false }));
vi.mock("@/hooks/use-visible-chat-read", () => ({ useVisibleChatRead: () => harness.chatRead }));
vi.mock("@/components/SmartImage", () => ({ SmartImage: () => null }));
vi.mock("@/components/identity/PlayerAvatar", () => ({ PlayerAvatar: () => null }));
vi.mock("@/components/identity/AvatarTier", () => ({ AvatarTier: () => null }));
vi.mock("@/components/identity/TierName", () => ({ TierName: () => null }));
vi.mock("@/components/chat/AttachmentMenu", () => ({ AttachmentMenu: () => null }));
vi.mock("@/components/chat/RecorderButton", () => ({ RecorderButton: () => null }));
vi.mock("@/components/chat/ReactionBar", () => ({
  REACTIONS: [],
  useReactionPicker: () => ({ pickerFor: null, setPickerFor: vi.fn() }),
  EmojiPicker: () => null,
  ReactTrigger: () => null,
}));
vi.mock("@/components/chat/TypingDots", () => ({ TypingDots: () => null }));
vi.mock("@/components/chat/DateDivider", () => ({
  DateDivider: () => null,
  formatDayLabel: () => "Today",
  isSameLocalDay: () => true,
}));
vi.mock("@/components/chat/SystemRow", () => ({ SystemRow: () => null }));
vi.mock("@/components/chat/ReplyQuote", () => ({ ReplyPreviewStrip: () => null, ReplyQuote: () => null }));
vi.mock("@/components/chat/VoiceBubble", () => ({ VoiceBubble: () => null }));
vi.mock("@/components/chat/ReactionPill", () => ({ ReactionPill: () => null }));
vi.mock("@/components/chat/SwipeToReply", () => ({
  SwipeToReply: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/chat/userColor", () => ({ userColor: () => "" }));
vi.mock("@/hooks/use-fresh-chat-media-url", () => ({ useFreshChatMediaUrl: (url: string | null) => url }));
vi.mock("@/hooks/use-long-press", () => ({ useLongPress: () => ({}) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/Shimmer", () => ({ Shimmer: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));

import { Route } from "@/routes/sessions_.$sessionId.chat";

const ChatRoute = Route.options.component as React.ComponentType;

async function mountChat() {
  render(<ChatRoute />);
  await waitFor(() =>
    expect(screen.getByPlaceholderText(/Send a message|Talk to the squad/)).toBeInTheDocument(),
  );
}

async function sendText(body: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: body } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(screen.getAllByText(body).length).toBeGreaterThan(0));
}

describe("029 chat roles and delivery recovery", () => {
  beforeEach(() => {
    harness.participantStatus = "joined";
    harness.insertCalls.length = 0;
    harness.insertBehaviors.length = 0;
    harness.persistedRows.length = 0;
    harness.subscribe = null;
    harness.toastError.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("a signed-in non-participant gets the players-only gate and never attempts an insert", async () => {
    harness.participantStatus = "left";
    render(<ChatRoute />);

    await waitFor(() => expect(screen.getByText("Players only")).toBeInTheDocument());
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
    expect(harness.insertCalls).toHaveLength(0);
  });

  it("keeps a refused insert retryable, never marks it sent, and reuses the same id", async () => {
    harness.insertBehaviors.push(() =>
      Promise.resolve({
        data: null,
        error: { code: "42501", message: "new row violates row-level security policy" },
      }),
    );
    await mountChat();
    await sendText("Trying while the chat is closed");

    await waitFor(() => expect(screen.getByText("chats.status.tapRetry")).toBeInTheDocument());
    // The refusal is surfaced, not swallowed, and nothing claims delivery.
    expect(screen.queryByText("Sending")).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivery not confirmed/i)).not.toBeInTheDocument();
    expect(harness.toastError).toHaveBeenCalled();

    const firstId = harness.insertCalls[0]?.payload.id;
    expect(firstId).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    expect(harness.insertCalls[0]?.payload.user_id).toBe(harness.playerId);
    expect(harness.insertCalls[0]?.payload.session_id).toBe(harness.sessionId);

    fireEvent.click(screen.getByRole("button", { name: "chats.status.tapRetry" }));
    await waitFor(() => expect(harness.insertCalls).toHaveLength(2));
    expect(harness.insertCalls[1]?.payload.id).toBe(firstId);
    await waitFor(() => expect(screen.queryByText("chats.status.tapRetry")).not.toBeInTheDocument());
  });

  it("does not turn a refused message into a success on a reconnect resync", async () => {
    harness.insertBehaviors.push(() =>
      Promise.resolve({ data: null, error: { code: "42501", message: "Chat is closed" } }),
    );
    await mountChat();
    await sendText("Refused before the reconnect");

    await waitFor(() => expect(screen.getByText("chats.status.tapRetry")).toBeInTheDocument());
    const refusedId = harness.insertCalls[0]?.payload.id;

    // The server holds nothing for this message; the socket comes back.
    harness.persistedRows.length = 0;
    await act(async () => {
      harness.subscribe?.("SUBSCRIBED");
      await Promise.resolve();
    });

    expect(screen.getByText("chats.status.tapRetry")).toBeInTheDocument();
    expect(screen.queryByText("Sending")).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivery not confirmed/i)).not.toBeInTheDocument();
    const rendered = Array.from(document.querySelectorAll<HTMLElement>("[data-message-id]")).map(
      (node) => node.dataset.messageId,
    );
    expect(rendered).toEqual([refusedId]);
  });
});
