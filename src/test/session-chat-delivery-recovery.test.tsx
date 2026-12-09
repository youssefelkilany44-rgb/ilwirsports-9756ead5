// @vitest-environment happy-dom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  playerId: "player-028-chat",
  sessionId: "session-028-chat",
  insertCalls: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  insertBehaviors: [] as Array<(payload: Record<string, unknown>) => Promise<unknown>>,
  messageInsert: null as null | ((payload: { new: Record<string, unknown> }) => unknown),
  rowsById: {} as Record<string, Record<string, unknown>>,
  toastError: vi.fn(),
  // The real hook memoises these callbacks; a fresh object per render would
  // re-run every effect that depends on `retry`.
  chatRead: { register: vi.fn(), retry: vi.fn() },
  session: {
    id: "session-028-chat",
    title: "Training session",
    host_id: "host-028-chat",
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
    id: "player-028-chat",
    display_name: "Player",
    avatar_url: null,
    display_tier: null,
    is_verified: false,
  },
}));

function rowsFor(table: string, filters: Record<string, unknown>) {
  if (table === "sessions") return [harness.session];
  if (table === "session_participants") {
    return filters.user_id
      ? [{ status: "joined" }]
      : [{ user_id: harness.playerId }];
  }
  if (table === "profiles") return [harness.profile];
  if (table === "session_chat_messages") {
    const row = typeof filters.id === "string" ? harness.rowsById[filters.id] : undefined;
    if (!row) return [];
    if (filters.session_id && row.session_id !== filters.session_id) return [];
    if (filters.user_id && row.user_id !== filters.user_id) return [];
    return [row];
  }
  return [];
}

function makeChannel() {
  const channel = {
    on(_type: string, filter: Record<string, unknown>, callback: (payload: any) => unknown) {
      if (filter.table === "session_chat_messages" && filter.event === "INSERT") {
        harness.messageInsert = callback;
      }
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
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ currentUserId: async () => harness.playerId }));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => harness.playerId }));
vi.mock("@/hooks/use-motion-preference", () => ({ useMotionPreference: () => ({ reduced: true }) }));
vi.mock("@/lib/chat-system-notif-prefs", () => ({ useChatSystemNotifEnabled: () => false }));
vi.mock("@/hooks/use-visible-chat-read", () => ({
  useVisibleChatRead: () => harness.chatRead,
}));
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
vi.mock("@/components/chat/SwipeToReply", () => ({ SwipeToReply: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/chat/userColor", () => ({ userColor: () => "" }));
vi.mock("@/hooks/use-fresh-chat-media-url", () => ({ useFreshChatMediaUrl: (url: string | null) => url }));
vi.mock("@/hooks/use-long-press", () => ({ useLongPress: () => ({}) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/Shimmer", () => ({ Shimmer: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));

import { Route } from "@/routes/sessions_.$sessionId.chat";

const ChatRoute = Route.options.component as React.ComponentType;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function rowForInsert(payload: Record<string, unknown>) {
  return {
    ...payload,
    id: payload.id,
    created_at: "2026-11-05T00:00:00.000Z",
    deleted_at: null,
    duration_ms: payload.duration_ms ?? null,
    media_width: payload.media_width ?? null,
    media_height: payload.media_height ?? null,
  };
}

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

async function publishMessage(row: Record<string, unknown>) {
  if (!harness.messageInsert) throw new Error("Session chat realtime INSERT handler was not registered");
  await act(async () => {
    await harness.messageInsert?.({ new: row });
  });
}

function renderedMessageIds(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>("[data-message-id]"))
    .map((node) => node.dataset.messageId)
    .filter((id): id is string => !!id);
}

describe("session chat delivery recovery", () => {
  beforeEach(() => {
    harness.insertCalls.length = 0;
    harness.insertBehaviors.length = 0;
    harness.messageInsert = null;
    harness.rowsById = {};
    harness.toastError.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("sends with a stable UUID and reconciles the exact realtime row to sent", async () => {
    await mountChat();
    await sendText("Training starts at seven");

    const payload = harness.insertCalls[0]?.payload;
    expect(payload?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    expect(payload?.session_id).toBe(harness.sessionId);
    expect(payload?.user_id).toBe(harness.playerId);
    await waitFor(() => expect(screen.queryByText("chats.status.sending")).not.toBeInTheDocument());

    const row = rowForInsert(payload!);
    harness.rowsById[String(payload!.id)] = row;
    await publishMessage(row);

    expect(screen.queryByText("chats.status.sending")).not.toBeInTheDocument();
    expect(screen.queryByText("chats.status.tapRetry")).not.toBeInTheDocument();
    expect(renderedMessageIds(document.body)).toEqual([payload!.id]);
  });

  it("keeps resolved failures retryable and reuses the same UUID after duplicate-key reconciliation", async () => {
    harness.insertBehaviors.push(() =>
      Promise.resolve({ data: null, error: { code: "42501", message: "Chat is closed" } }),
    );
    await mountChat();
    await sendText("I will retry this");
    await waitFor(() => expect(screen.getByText("chats.status.tapRetry")).toBeInTheDocument());

    const firstId = harness.insertCalls[0]?.payload.id;
    expect(firstId).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    const persisted = rowForInsert(harness.insertCalls[0].payload);
    harness.rowsById[String(firstId)] = persisted;
    harness.insertBehaviors.push(() =>
      Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } }),
    );

    fireEvent.click(screen.getByRole("button", { name: "chats.status.tapRetry" }));
    await waitFor(() => expect(screen.queryByText("chats.status.tapRetry")).not.toBeInTheDocument());

    expect(harness.insertCalls).toHaveLength(2);
    expect(harness.insertCalls.map((call) => call.payload.id)).toEqual([firstId, firstId]);
    expect(renderedMessageIds(document.body)).toEqual([firstId]);
  });

  it("clears sending after a rejected network promise and labels the outcome unconfirmed", async () => {
    const request = deferred<{ data: null; error: null }>();
    harness.insertBehaviors.push(() => request.promise);
    await mountChat();
    await sendText("Network may have dropped");
    expect(screen.getByText("chats.status.sending")).toBeInTheDocument();

    await act(async () => {
      request.reject(new TypeError("Failed to fetch"));
      await request.promise.catch(() => undefined);
    });

    await waitFor(
      () => expect(screen.getByText("chats.status.deliveryUnknown")).toBeInTheDocument(),
      { timeout: 1_500 },
    );
    expect(screen.queryByText("chats.status.sending")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "chats.status.retrySafely" })).toBeInTheDocument();
  });

  it("recovers a hung insert after a late response without creating a second message", async () => {
    const request = deferred<{ data: null; error: null }>();
    harness.insertBehaviors.push(() => request.promise);
    await mountChat();
    const realSetTimeout = globalThis.setTimeout.bind(globalThis);
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
      realSetTimeout(handler, typeof timeout === "number" && timeout >= 10_000 ? 1 : timeout, ...args)) as typeof setTimeout);
    await act(async () => {
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "Late response check" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await Promise.resolve();
    });
    expect(harness.insertCalls).toHaveLength(1);
    const firstId = harness.insertCalls[0]?.payload.id;

    await waitFor(() => expect(screen.getByText("chats.status.deliveryUnknown")).toBeInTheDocument());

    const persisted = rowForInsert(harness.insertCalls[0].payload);
    harness.rowsById[String(firstId)] = persisted;
    await act(async () => {
      request.resolve({ data: null, error: null });
      await request.promise;
    });

    await waitFor(() => expect(screen.queryByText("chats.status.deliveryUnknown")).not.toBeInTheDocument());
    expect(screen.queryByText("chats.status.sending")).not.toBeInTheDocument();
    expect(harness.insertCalls).toHaveLength(1);
    expect(renderedMessageIds(document.body)).toEqual([firstId]);
  });

  it("keeps two identical messages attached to their own IDs when realtime arrives out of order", async () => {
    const { container } = render(<ChatRoute />);
    await waitFor(() =>
      expect(screen.getByPlaceholderText(/Send a message|Talk to the squad/)).toBeInTheDocument(),
    );
    await sendText("Same text, two sends");
    await sendText("Same text, two sends");

    const ids = harness.insertCalls.map((call) => call.payload.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    expect(ids[1]).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    expect(ids[0]).not.toBe(ids[1]);

    await publishMessage(rowForInsert(harness.insertCalls[1].payload));
    await publishMessage(rowForInsert(harness.insertCalls[0].payload));

    expect(renderedMessageIds(container)).toEqual(ids);
    expect(screen.queryAllByText("Same text, two sends")).toHaveLength(2);
    expect(screen.queryByText("chats.status.sending")).not.toBeInTheDocument();
  });
});
