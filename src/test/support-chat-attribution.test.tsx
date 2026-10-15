import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SupportChat } from "@/components/support/SupportChat";

type Message = {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_role: "user" | "admin";
  body: string;
  created_at: string;
};
type ProfileResult = {
  data: Array<{ id: string; display_name: string | null }> | null;
  error: { message: string } | null;
};
type Channel = {
  active: boolean;
  handlers: Array<{ table: string; callback: (payload: { new: Message }) => void }>;
  on: (event: string, filter: { table: string }, callback: (payload: { new: Message }) => void) => Channel;
};

const boundary = vi.hoisted(() => ({
  uid: "customer" as string | null | undefined,
  snapshots: {} as Record<string, Message[]>,
  channels: [] as Channel[],
  profileCalls: [] as string[][],
  profileLookup: vi.fn<(ids: string[]) => Promise<ProfileResult>>(),
  sent: [] as Array<Omit<Message, "id" | "created_at">>,
  messageReads: 0,
}));

vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => boundary.uid }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("framer-motion", async () => {
  const { createElement, forwardRef } = await import("react");
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    motion: {
      div: forwardRef<HTMLDivElement, Record<string, unknown>>(
        ({ initial, animate, transition, ...props }, ref) => createElement("div", { ...props, ref }),
      ),
    },
  };
});
vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: (channel: Channel) => { channel.active = true; },
  safeRemoveChannel: (channel: Channel) => { channel.active = false; },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let filter = "thread-a";
      let inserted: Omit<Message, "id" | "created_at"> | undefined;
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === "id" || column === "thread_id") filter = value;
          return query;
        },
        update: () => query,
        insert: (value: Omit<Message, "id" | "created_at">) => {
          inserted = value;
          return query;
        },
        maybeSingle: async () => ({
          data: {
            id: filter,
            user_id: "customer",
            user_typing_at: null,
            admin_typing_at: null,
            user_unread_count: 0,
            admin_unread_count: 0,
          },
          error: null,
        }),
        order: async () => {
          boundary.messageReads++;
          return { data: [...(boundary.snapshots[filter] ?? [])], error: null };
        },
        single: async () => {
          if (!inserted) throw new Error("Expected a support message insert");
          boundary.sent.push(inserted);
          return {
            data: { ...inserted, id: `sent-${boundary.sent.length}`, created_at: "2026-10-13T12:00:00Z" },
            error: null,
          };
        },
        in: (_column: string, ids: string[]) => {
          if (table !== "profiles") throw new Error("Unexpected lookup table");
          boundary.profileCalls.push([...ids]);
          return boundary.profileLookup(ids);
        },
        then: (resolve: (value: { data: null; error: null }) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return query;
    },
    channel: () => {
      const channel: Channel = {
        active: false,
        handlers: [],
        on: (_event, filter, callback) => {
          channel.handlers.push({ table: filter.table, callback });
          return channel;
        },
      };
      boundary.channels.push(channel);
      return channel;
    },
  },
}));

function message(id: string, sender_id = "customer", sender_role: Message["sender_role"] = "user", thread_id = "thread-a"): Message {
  return { id, thread_id, sender_id, sender_role, body: `Body ${id}`, created_at: "2026-10-13T11:00:00Z" };
}

async function incoming(row: Message) {
  await act(async () => {
    const channel = [...boundary.channels].reverse().find((candidate) => candidate.active);
    if (!channel) throw new Error("No active realtime subscription");
    channel.handlers.find((handler) => handler.table === "support_messages")!.callback({ new: row });
  });
}

function deferredProfiles() {
  let resolve!: (result: ProfileResult) => void;
  const promise = new Promise<ProfileResult>((done) => { resolve = done; });
  return { promise, resolve };
}

function alignment(body: string) {
  return screen.getByText(body).parentElement!.parentElement!;
}

beforeEach(() => {
  // The production JSX transform provides React; Vitest's minimal config uses classic JSX.
  vi.stubGlobal("React", React);
  boundary.uid = "customer";
  boundary.snapshots = { "thread-a": [message("existing")] };
  boundary.channels = [];
  boundary.profileCalls = [];
  boundary.sent = [];
  boundary.messageReads = 0;
  boundary.profileLookup.mockReset();
  boundary.profileLookup.mockImplementation(async (ids) => ({
    data: ids.map((id) => ({ id, display_name: `Staff ${id}` })),
    error: null,
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SupportChat mounted composer context", () => {
  it("seeds newly supplied order context without rebooting an existing thread", async () => {
    const view = render(<SupportChat asRole="user" />);
    const composer = await screen.findByRole("textbox");
    expect(composer).toHaveValue("");
    view.rerender(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    await waitFor(() => expect(composer).toHaveValue("About order #ORDER-A: "));
    expect(boundary.messageReads).toBe(1);
  });

  it("replaces untouched generated order/topic context and removes obsolete context", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    await waitFor(() => expect(composer).toHaveValue("About order #ORDER-A: "));
    view.rerender(<SupportChat asRole="user" composerPrefill="Refund request for order #ORDER-B: " />);
    await waitFor(() => expect(composer).toHaveValue("Refund request for order #ORDER-B: "));
    view.rerender(<SupportChat asRole="user" composerPrefill={null} />);
    await waitFor(() => expect(composer).toHaveValue(""));
    expect(boundary.messageReads).toBe(1);
  });

  it("preserves a genuinely edited draft when order/topic changes", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    fireEvent.change(composer, { target: { value: "Please check my delivery, not a refund." } });
    view.rerender(<SupportChat asRole="user" composerPrefill="Refund request for order #ORDER-B: " />);
    await act(async () => {});
    expect(composer).toHaveValue("Please check my delivery, not a refund.");
  });

  it("treats typed text matching the old generated reference as user-owned", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    fireEvent.change(composer, { target: { value: "Edited" } });
    fireEvent.change(composer, { target: { value: "About order #ORDER-A: " } });
    view.rerender(<SupportChat asRole="user" composerPrefill="About order #ORDER-B: " />);
    await act(async () => {});
    expect(composer).toHaveValue("About order #ORDER-A: ");
  });

  it("does not reseed a deliberately cleared composer after realtime or context changes", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    fireEvent.change(composer, { target: { value: "" } });
    await incoming(message("reply", "colleague", "admin"));
    view.rerender(<SupportChat asRole="user" composerPrefill="About order #ORDER-B: " />);
    await act(async () => {});
    expect(composer).toHaveValue("");
  });

  it("does not reseed a just-sent generated message on optimistic/realtime/context updates", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(boundary.sent).toHaveLength(1));
    expect(boundary.sent[0]).toMatchObject({ body: "About order #ORDER-A:", sender_id: "customer", sender_role: "user" });
    expect(composer).toHaveValue("");
    await incoming(message("reply", "colleague", "admin"));
    view.rerender(<SupportChat asRole="user" composerPrefill="Refund request for order #ORDER-B: " />);
    await act(async () => {});
    expect(composer).toHaveValue("");
  });

  it("does not prefill an empty thread and preserves the first-message context contract", async () => {
    boundary.snapshots["thread-a"] = [];
    const view = render(<SupportChat asRole="user" contextOrderId="order-a" composerPrefill="About order #ORDER-A: " />);
    const composer = await screen.findByRole("textbox");
    expect(composer).toHaveValue("");
    fireEvent.change(composer, { target: { value: "Where is my item?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(boundary.sent).toHaveLength(1));
    expect(boundary.sent[0].body).toBe("[Context: order order-a]\nWhere is my item?");
    view.rerender(<SupportChat asRole="user" contextOrderId="order-b" composerPrefill="About order #ORDER-B: " />);
    await act(async () => {});
    expect(composer).toHaveValue("");
  });

  it("does not carry an authored draft or its ownership into a different identity", async () => {
    const view = render(<SupportChat asRole="user" composerPrefill="About order #ORDER-A: " />);
    const originalComposer = await screen.findByRole("textbox");
    fireEvent.change(originalComposer, { target: { value: "Private draft for the first account" } });
    boundary.uid = "different-customer";
    view.rerender(<SupportChat asRole="user" composerPrefill="About order #ORDER-B: " />);
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("About order #ORDER-B: "));
    expect(screen.getByRole("textbox")).not.toHaveValue("Private draft for the first account");
  });

  it("clears the previous conversation and composer after logout", async () => {
    const view = render(<SupportChat asRole="user" />);
    const composer = await screen.findByRole("textbox");
    fireEvent.change(composer, { target: { value: "Private unsent draft" } });
    boundary.uid = null;
    view.rerender(<SupportChat asRole="user" />);
    await screen.findByText("Please sign in to contact support.");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Body existing")).not.toBeInTheDocument();
    expect(boundary.channels.every((channel) => !channel.active)).toBe(true);
  });

  it("does not keep a draft from another selected admin thread", async () => {
    boundary.uid = "viewer";
    boundary.snapshots["thread-b"] = [message("replacement", "customer", "user", "thread-b")];
    const view = render(<SupportChat asRole="admin" threadId="thread-a" />);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Reply intended only for thread A" } });
    view.rerender(<SupportChat asRole="admin" threadId="thread-b" />);
    await screen.findByText("Body replacement");
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.queryByText("Body existing")).not.toBeInTheDocument();
  });

  it("never seeds a customer prefill into an admin composer", async () => {
    boundary.uid = "viewer";
    render(<SupportChat asRole="admin" threadId="thread-a" composerPrefill="About order #ORDER-A: " />);
    expect(await screen.findByRole("textbox")).toHaveValue("");
  });
});

describe("SupportChat colleague attribution lifecycle", () => {
  beforeEach(() => {
    boundary.uid = "viewer";
    boundary.snapshots["thread-a"] = [message("own", "viewer", "admin"), message("initial", "first", "admin"), message("customer")];
  });

  it("names initial and new realtime colleagues, excludes self/customer, and deduplicates lookups", async () => {
    const view = render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByText("Staff first");
    expect(boundary.profileCalls).toEqual([["first"]]);
    await incoming(message("new", "second", "admin"));
    await screen.findByText("Staff second");
    expect(boundary.profileCalls).toEqual([["first"], ["second"]]);
    await incoming(message("same-sender", "second", "admin"));
    await incoming(message("another-customer"));
    await incoming(message("another-own", "viewer", "admin"));
    view.rerender(<SupportChat asRole="admin" threadId="thread-a" subjectLabel="Same thread" />);
    await act(async () => {});
    expect(boundary.profileCalls).toHaveLength(2);
    expect(alignment("Body own")).toHaveClass("justify-end");
    expect(alignment("Body initial")).toHaveClass("justify-start");
    expect(alignment("Body new")).toHaveClass("justify-start");
    expect(alignment("Body customer")).toHaveClass("justify-start");
  });

  it("keeps customer view anonymous with no profiles lookup, including realtime staff", async () => {
    boundary.uid = "customer";
    render(<SupportChat asRole="user" />);
    await screen.findByRole("textbox");
    await incoming(message("new", "second", "admin"));
    expect(screen.getByText("ILWIR Support")).toBeInTheDocument();
    expect(screen.queryByText(/^Staff /)).not.toBeInTheDocument();
    expect(boundary.profileCalls).toEqual([]);
    expect(alignment("Body customer")).toHaveClass("justify-end");
    expect(alignment("Body initial")).toHaveClass("justify-start");
    expect(alignment("Body new")).toHaveClass("justify-start");
  });

  it("uses identity rather than role even when an own message has a different role", async () => {
    boundary.snapshots["thread-a"] = [message("own-other-role", "viewer", "user"), message("peer", "first", "admin")];
    render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByText("Staff first");
    expect(alignment("Body own-other-role")).toHaveClass("justify-end");
    expect(alignment("Body peer")).toHaveClass("justify-start");
  });

  it("merges overlapping lookups without dropping names or requerying pending senders", async () => {
    const pending = deferredProfiles();
    boundary.profileLookup.mockImplementationOnce(() => pending.promise);
    render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByRole("textbox");
    await incoming(message("new", "second", "admin"));
    await screen.findByText("Staff second");
    expect(boundary.profileCalls).toEqual([["first"], ["second"]]);
    await act(async () => { pending.resolve({ data: [{ id: "first", display_name: "Staff first" }], error: null }); });
    expect(screen.getByText("Staff first")).toBeInTheDocument();
    expect(screen.getByText("Staff second")).toBeInTheDocument();
  });

  it.each(["thread", "role", "identity"] as const)("discards a stale lookup across a %s switch", async (change) => {
    const pending = deferredProfiles();
    boundary.profileLookup.mockImplementationOnce(() => pending.promise);
    boundary.snapshots["thread-b"] = [message("replacement", "first", "admin", "thread-b")];
    const view = render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByRole("textbox");
    expect(boundary.profileCalls).toEqual([["first"]]);
    if (change === "identity") boundary.uid = "next-viewer";
    view.rerender(<SupportChat asRole={change === "role" ? "user" : "admin"} threadId={change === "thread" ? "thread-b" : "thread-a"} />);
    if (change === "role") {
      await screen.findByPlaceholderText("Describe your issue…");
    } else {
      await screen.findByText("Staff first");
    }
    await act(async () => { pending.resolve({ data: [{ id: "first", display_name: "Stale private name" }], error: null }); });
    expect(screen.queryByText("Stale private name")).not.toBeInTheDocument();
    if (change === "role") expect(boundary.profileCalls).toHaveLength(1);
    else expect(screen.getByText("Staff first")).toBeInTheDocument();
  });

  it("does not retry missing or nameless profiles on each new message", async () => {
    boundary.profileLookup.mockResolvedValue({ data: [{ id: "first", display_name: null }], error: null });
    const view = render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByRole("textbox");
    await incoming(message("repeat", "first", "admin"));
    await incoming(message("new", "missing", "admin"));
    await incoming(message("repeat-missing", "missing", "admin"));
    view.rerender(<SupportChat asRole="admin" threadId="thread-a" subjectLabel="Rerender" />);
    await act(async () => {});
    expect(boundary.profileCalls).toEqual([["first"], ["missing"]]);
    expect(screen.queryByText(/^Staff /)).not.toBeInTheDocument();
  });

  it.each(["response", "rejection"] as const)("logs a %s lookup failure without PII and without repeated queries", async (failure) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const detail = "Private profile first staff@example.invalid";
    if (failure === "response") boundary.profileLookup.mockResolvedValue({ data: null, error: { message: detail } });
    else boundary.profileLookup.mockRejectedValue(new Error(detail));
    render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByRole("textbox");
    await waitFor(() => expect(warn).toHaveBeenCalledWith("Support staff names could not be loaded."));
    await incoming(message("repeat", "first", "admin"));
    expect(boundary.profileCalls).toEqual([["first"]]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(detail);
    expect(screen.queryByText(detail)).not.toBeInTheDocument();
    expect(screen.getByText("Body initial")).toBeInTheDocument();
  });

  it("ignores a stale failed lookup after unmount", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pending = deferredProfiles();
    boundary.profileLookup.mockImplementationOnce(() => pending.promise);
    const view = render(<SupportChat asRole="admin" threadId="thread-a" />);
    await screen.findByRole("textbox");
    view.unmount();
    await act(async () => { pending.resolve({ data: null, error: { message: "Private stale error" } }); });
    expect(warn).not.toHaveBeenCalled();
    expect(boundary.channels.every((channel) => !channel.active)).toBe(true);
  });
});
