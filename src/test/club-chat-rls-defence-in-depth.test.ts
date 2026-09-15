import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SRC = "src/lib/club-chat.functions.ts";

/**
 * Wave 4 P1 — club chat defence in depth.
 *
 * Before this, every club-chat read/write ran through `supabaseAdmin`, so the
 * ONLY thing standing between a caller and another club's messages was the
 * membership `if` in the handler. The database already had correct policies
 * (`club_chat_messages_select` member-only + block filtering,
 * `club_chat_messages_insert` sender + mute checked,
 * `club_chat_messages_soft_delete` sender-or-admin) and `authenticated`
 * already held the grants — they were simply being bypassed.
 *
 * These tests pin the three data paths to the request-scoped user client so a
 * buggy or compromised handler cannot widen access beyond the policies.
 */
describe("club chat runs message data paths under the caller's RLS", () => {
  const src = read(SRC);

  const sliceFn = (name: string, next: string) => {
    const start = src.indexOf(`export const ${name}`);
    expect(start, `${name} not found`).toBeGreaterThan(-1);
    const end = src.indexOf(`export const ${next}`);
    return src.slice(start, end > start ? end : undefined);
  };

  it("message reads use the caller's client, not the service role", () => {
    const body = sliceFn("getClubChatMessages", "sendClubChatMessage");
    const query = body.slice(body.indexOf('.from("club_chat_messages")') - 200);
    expect(query).toContain("callerDb");
    expect(
      /\(supabaseAdmin as any\)\s*\n?\s*\.from\("club_chat_messages"\)/.test(body),
      "club_chat_messages must never be read through the service role",
    ).toBe(false);
  });

  it("keeps every ordinary access/data read request-scoped", () => {
    const body = sliceFn("getClubChatMessages", "sendClubChatMessage");
    const protectedTables = [
      "club_members",
      "clubs",
      "user_blocks",
      "club_chat_messages",
      "club_member_mutes",
    ];

    for (const table of protectedTables) {
      expect(
        body,
        `${table} must not be read through the service role`,
      ).not.toMatch(new RegExp(`\\(supabaseAdmin as any\\)[\\s\\S]{0,80}\\.from\\(\\"${table}\\"\\)`));
      expect(body).toMatch(new RegExp(`callerDb[\\s\\S]{0,120}\\.from\\(\\"${table}\\"\\)`));
    }

    // The only service-role reads in this handler are control-plane channel
    // metadata and a bounded display-only profile lookup.
    const serviceTables = Array.from(
      body.matchAll(/\(supabaseAdmin as any\)\s*\.from\("([^"]+)"\)/g),
      (match) => match[1],
    );
    expect(new Set(serviceTables)).toEqual(new Set(["club_chat_channels", "profiles"]));
  });

  it("sending a message inserts under the caller's client", () => {
    const body = sliceFn("sendClubChatMessage", "deleteClubChatMessage");
    const insert = body.slice(body.indexOf(".insert({"), body.indexOf(".insert({") + 40);
    expect(insert.length).toBeGreaterThan(0);
    expect(
      /\(supabaseAdmin as any\)\s*\n?\s*\.from\("club_chat_messages"\)/.test(body),
      "message insert must be RLS-scoped so mutes and membership re-check in the DB",
    ).toBe(false);
    expect(body).toContain("context.supabase");
  });

  it("soft delete is RLS-scoped AND treats zero affected rows as denial", () => {
    const body = sliceFn("deleteClubChatMessage", "muteClubMember");
    expect(body).toContain("context.supabase");
    // An RLS refusal on UPDATE returns no error and no rows. Without the row
    // count check a denied delete would report success to the caller and still
    // append a moderation-log entry for an action that never happened.
    expect(body).toMatch(/deletedRows/);
    expect(body).toMatch(/length === 0/);
    expect(body).toMatch(/Not authorized to delete this message/);
    expect(
      body.indexOf("deletedRows.length === 0"),
      "the authorization check must precede the moderation-log write",
    ).toBeLessThan(body.indexOf("club_chat_moderation_logs"));
  });

  it("non-member callers still get the friendly restricted surface", () => {
    const body = sliceFn("getClubChatMessages", "sendClubChatMessage");
    // The app-level check is kept: RLS returns an empty list, which would read
    // as "no messages yet" rather than "you are not in this club".
    expect(body).toContain('status: "restricted" as const');
    expect(body.indexOf("if (!isMember)")).toBeLessThan(
      body.indexOf('.from("club_chat_messages")'),
    );
  });

  it("never embeds profiles into club_chat_messages", () => {
    // `club_chat_messages.sender_id` has a FK to `auth.users`, not to
    // `public.profiles`. PostgREST cannot infer that relationship, so an
    // embedded `sender:profiles(...)` made the read AND the insert RETURNING
    // fail outright — the room hung on its skeleton and no message could send.
    // Senders are resolved with a separate bounded lookup instead.
    expect(src).not.toMatch(/sender:profiles\(/);
  });

  it("sender lookups request only display columns and never contact details", () => {
    expect(src).not.toMatch(/\bemail\b/);
    expect(src).not.toMatch(/\bphone\b/);
    const lookups = src.match(/\.select\("id, display_name, avatar_url"\)/g) ?? [];
    expect(lookups.length).toBeGreaterThanOrEqual(2);
  });

  it("a failed sender lookup does not take down the whole room", () => {
    const body = sliceFn("getClubChatMessages", "sendClubChatMessage");
    expect(body).toMatch(/sender lookup error/);
    // Names are cosmetic: the read logs and continues rather than throwing.
    const after = body.slice(body.indexOf("sender lookup error"));
    expect(after.slice(0, 200)).not.toMatch(/throw new Error/);
  });
});
