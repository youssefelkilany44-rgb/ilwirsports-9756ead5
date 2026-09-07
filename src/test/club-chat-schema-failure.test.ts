import { describe, expect, it } from "vitest";
import { resolveChannelReadState } from "@/lib/club-chat.functions";

/**
 * 002 C-01: a schema failure must not report `reason: "unshipped"`.
 *
 * The channel select and the auto-provision insert both fail silently when
 * `club_chat_channels` is absent; the old handler fell through to
 * `{ status: "disabled", reason: "unshipped" }`, which surfaces render as
 * "coming soon". These cases pin the four-state split from plan.md A5.2:
 * a read that throws is `{ status: "error", reason: "schema" }` with a retry.
 */
describe("002 C-01: channel read states separate schema failure from unshipped", () => {
  it("maps a channel-select error to error/schema, never unshipped", () => {
    expect(
      resolveChannelReadState({
        channelError: { code: "PGRST205", message: "table not found" },
        channel: null,
        provisionError: null,
        canBypassDisabled: false,
      }),
    ).toEqual({ status: "error", reason: "schema" });
  });

  it("maps a provision-insert error to error/schema, never unshipped", () => {
    expect(
      resolveChannelReadState({
        channelError: null,
        channel: null,
        provisionError: { code: "42501", message: "permission denied" },
        canBypassDisabled: false,
      }),
    ).toEqual({ status: "error", reason: "schema" });
  });

  it("fails closed when there is no channel and no error either", () => {
    expect(
      resolveChannelReadState({
        channelError: null,
        channel: null,
        provisionError: null,
        canBypassDisabled: false,
      }),
    ).toEqual({ status: "error", reason: "schema" });
  });

  it("keeps the genuine disabled state for a switched-off channel", () => {
    expect(
      resolveChannelReadState({
        channelError: null,
        channel: { enabled: false },
        provisionError: null,
        canBypassDisabled: false,
      }),
    ).toEqual({ status: "disabled", reason: "unshipped" });
  });

  it("reads ready for an enabled channel, and for owners/admins on a disabled one", () => {
    const base = {
      channelError: null,
      provisionError: null,
      canBypassDisabled: false,
    } as const;
    expect(
      resolveChannelReadState({ ...base, channel: { enabled: true } }),
    ).toEqual({ status: "ready", reason: null });
    expect(
      resolveChannelReadState({
        ...base,
        channel: { enabled: false },
        canBypassDisabled: true,
      }),
    ).toEqual({ status: "ready", reason: null });
  });

  it("NEGATIVE CONTROL: the old fall-through mapping is rejected", () => {
    // The shipped bug: null channel + failed read -> disabled/unshipped.
    const oldMapping = { status: "disabled", reason: "unshipped" };
    const fixed = resolveChannelReadState({
      channelError: { message: "relation does not exist" },
      channel: null,
      provisionError: { message: "relation does not exist" },
      canBypassDisabled: false,
    });
    expect(fixed).not.toEqual(oldMapping);
    expect(fixed).toEqual({ status: "error", reason: "schema" });
  });
});
