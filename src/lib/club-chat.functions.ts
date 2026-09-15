import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export interface ClubChatMessage {
  id: string;
  channel_id: string;
  sender_id: string | null;
  body: string;
  deleted_at: string | null;
  created_at: string;
  sender?: {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

export interface ClubChatChannel {
  id: string;
  club_id: string;
  enabled: boolean;
  retention_days: number;
  created_at: string;
  updated_at: string;
}

export interface ClubMemberMute {
  club_id: string;
  user_id: string;
  muted_until: string;
}

/**
 * Pure helper functions for testability and business rules (T-CH11)
 */

/**
 * C-01 (spec 002): a schema failure must never report `reason: "unshipped"`.
 *
 * Before this helper, the channel select and the auto-provision insert both
 * failed silently when `club_chat_channels` was absent, and the handler fell
 * through to `status: "disabled", reason: "unshipped"` — which the room renders
 * as "coming soon". A failed read rendered as absence (Constitution V).
 *
 * Four states, kept separate:
 * - read threw (select or provision) -> `{ status: "error", reason: "schema" }`
 *   with a retry at the surface. NEVER "unshipped".
 * - channel exists and is enabled (or caller can bypass) -> ready.
 * - channel exists but disabled for this caller -> disabled/unshipped (genuine).
 */
export type ClubChatReadState =
  | { status: "ready"; reason: null }
  | { status: "disabled"; reason: "unshipped" }
  | { status: "error"; reason: "schema" };

export function resolveChannelReadState(input: {
  channelError: unknown;
  channel: { enabled: boolean } | null;
  provisionError: unknown;
  canBypassDisabled: boolean;
}): ClubChatReadState {
  // A read that throws is a schema/backend failure, never "unshipped".
  if (input.channelError) return { status: "error", reason: "schema" };
  if (input.channel) {
    if (input.channel.enabled || input.canBypassDisabled) {
      return { status: "ready", reason: null };
    }
    return { status: "disabled", reason: "unshipped" };
  }
  // No channel and no select error means auto-provision was attempted: a
  // provision failure is still a failed read, never absence.
  if (input.provisionError) return { status: "error", reason: "schema" };
  // No channel, no error anywhere: fail closed rather than claim "unshipped".
  return { status: "error", reason: "schema" };
}
export function isUserMuted(
  mute: { muted_until: string } | null | undefined,
  now: number = Date.now()
): boolean {
  if (!mute?.muted_until) return false;
  const until = new Date(mute.muted_until).getTime();
  return until > now;
}

export function filterMessagesForViewer(
  messages: ClubChatMessage[],
  options: {
    viewerId: string;
    blockedUserIds?: string[];
    retentionCutoff?: string | number | Date;
  }
): ClubChatMessage[] {
  const blockedSet = new Set(options.blockedUserIds ?? []);
  const cutoffMs = options.retentionCutoff
    ? new Date(options.retentionCutoff).getTime()
    : 0;

  return messages.filter((m) => {
    // 1. Soft-deleted messages are omitted from normal viewer feeds
    if (m.deleted_at != null) return false;

    // 2. Blocked senders are omitted
    if (m.sender_id && blockedSet.has(m.sender_id)) return false;

    // 3. Retention cutoff
    if (cutoffMs > 0) {
      const createdMs = new Date(m.created_at).getTime();
      if (createdMs < cutoffMs) return false;
    }

    return true;
  });
}

export function checkRateLimit(
  recentTimestamps: number[],
  now: number = Date.now(),
  maxAllowed: number = 5,
  windowMs: number = 10_000
): { allowed: boolean; remainingMs?: number } {
  const windowStart = now - windowMs;
  const inWindow = recentTimestamps.filter((t) => t > windowStart);
  if (inWindow.length >= maxAllowed) {
    const oldestInWindow = Math.min(...inWindow);
    const retryAfter = Math.max(0, oldestInWindow + windowMs - now);
    return { allowed: false, remainingMs: retryAfter };
  }
  return { allowed: true };
}

// In-memory rate limiting map: key = `${clubId}:${userId}` -> timestamp[]
const userRateLimits = new Map<string, number[]>();

/**
 * T-CH03: Get Channel & Message History
 */
export const getClubChatMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).default(50),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const callerDb = context.supabase as any;

    // Keep the access checks request-scoped. They are a friendly early return,
    // while the message query below remains protected by database RLS.
    const { data: membership, error: membershipError } = await callerDb
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const { data: club, error: clubError } = await callerDb
      .from("clubs")
      .select("owner_id")
      .eq("id", data.clubId)
      .maybeSingle();

    if (membershipError || clubError) {
      console.error("[getClubChatMessages] access check error", membershipError ?? clubError);
      throw new Error("Could not verify club chat access");
    }

    const isOwner = club?.owner_id === userId;
    const isMember = !!membership || isOwner;

    if (!isMember) {
      return {
        status: "restricted" as const,
        reason: "restricted" as const,
        channel: null,
        messages: [] as ClubChatMessage[],
        nextCursor: null,
      };
    }

    // Get or auto-provision channel for club.
    // C-01: capture read errors. A missing `club_chat_channels` table makes
    // BOTH calls below fail; ignoring those errors reported "unshipped".
    const channelFields = "id, club_id, enabled, retention_days, created_at, updated_at";
    const { data: callerChannel, error: channelError } = await callerDb
      .from("club_chat_channels")
      .select(channelFields)
      .eq("club_id", data.clubId)
      .maybeSingle();

    let channel = callerChannel;
    let provisionError: unknown = null;
    if (!channel && !channelError) {
      // Channel state is control-plane metadata. A member's request-scoped
      // read is tried first; the bounded service-role fallback distinguishes a
      // disabled channel from an absent one and is never used for messages.
      const { data: controlChannel, error: controlChannelError } = await (supabaseAdmin as any)
        .from("club_chat_channels")
        .select(channelFields)
        .eq("club_id", data.clubId)
        .maybeSingle();

      channel = controlChannel;
      if (controlChannelError) {
        provisionError = controlChannelError;
      }
    }

    if (!channel && !channelError && !provisionError) {
      // Auto-provision channel with the service role because the authenticated
      // policy intentionally permits channel reads but not member inserts.
      const { data: newChan, error } = await (supabaseAdmin as any)
        .from("club_chat_channels")
        .insert({ club_id: data.clubId, enabled: true, retention_days: 90 })
        .select(channelFields)
        .single();
      if (!error && newChan) {
        channel = newChan;
      } else {
        provisionError = error ?? new Error("channel provision returned no row");
      }
    }

    const read = resolveChannelReadState({
      channelError,
      channel: channel ?? null,
      provisionError,
      canBypassDisabled: isOwner || membership?.role === "admin",
    });
    if (read.status !== "ready") {
      return {
        status: read.status,
        reason: read.reason,
        channel: channel ?? null,
        messages: [] as ClubChatMessage[],
        nextCursor: null,
      };
    }

    // Fetch user blocks
    const { data: blocks, error: blocksError } = await callerDb
      .from("user_blocks")
      .select("blocked_id")
      .eq("blocker_id", userId);
    if (blocksError) {
      console.error("[getClubChatMessages] block lookup error", blocksError);
      throw new Error("Could not load club chat blocks");
    }
    const blockedIds: string[] = (blocks ?? []).map((b: any) => b.blocked_id);

    // Retention cutoff
    const retentionCutoff = new Date(
      Date.now() - (channel.retention_days ?? 90) * 24 * 60 * 60 * 1000
    ).toISOString();

    // Defence in depth: the message read runs as the SIGNED-IN USER, not the
    // service role, so `club_chat_messages_select` re-checks club membership,
    // channel enablement and blocked senders in the database. The application
    // membership check above stays as the friendly `restricted` surface; RLS is
    // the security boundary. A bug here can no longer leak another club's chat.
    //
    // No embedded profiles relation here: `club_chat_messages.sender_id`
    // has a foreign key to `auth.users`, NOT to `public.profiles`, so PostgREST
    // cannot infer that relationship and rejects the whole query with
    // "Could not find a relationship between 'club_chat_messages' and
    // 'profiles'". That failure threw before any message was returned, which is
    // why the room sat on its loading skeleton forever. Senders are resolved in
    // one batched lookup below instead.
    let query = callerDb
      .from("club_chat_messages")
      .select(
        `
        id,
        channel_id,
        sender_id,
        body,
        deleted_at,
        created_at
      `
      )
      .eq("channel_id", channel.id)
      .is("deleted_at", null)
      .gte("created_at", retentionCutoff)
      .order("created_at", { ascending: false })
      .limit(data.limit);

    if (data.cursor) {
      query = query.lt("created_at", data.cursor);
    }

    const { data: rawMessages, error } = await query;
    if (error) {
      console.error("[getClubChatMessages] query error", error);
      throw new Error("Could not load club chat messages");
    }

    const filtered = filterMessagesForViewer((rawMessages ?? []) as ClubChatMessage[], {
      viewerId: userId,
      blockedUserIds: blockedIds,
      retentionCutoff,
    });

    // Resolve display identity for the senders on this page only. This uses the
    // service role deliberately: `profiles` is readable only when `is_public` is
    // true or the row is the caller's own, so a club-mate with a private profile
    // would otherwise render nameless to their own club. Inside a club room
    // members are entitled to each other's display name, so the lookup is bounded
    // to sender ids already present in this channel and to the three display
    // columns. Nothing else crosses this boundary.
    // `sender_id` is null for system rows, which have no profile to resolve.
    const senderIds = Array.from(
      new Set(filtered.filter((m) => m.sender_id).map((m) => m.sender_id as string)),
    );
    if (senderIds.length > 0) {
      const { data: senderProfiles, error: senderError } = await (supabaseAdmin as any)
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", senderIds);
      if (senderError) {
        // Names are cosmetic; never fail the whole room over them.
        console.error("[getClubChatMessages] sender lookup error", senderError);
      }
      const byId = new Map(
        ((senderProfiles ?? []) as Array<NonNullable<ClubChatMessage["sender"]>>).map(
          (p) => [p.id, p],
        ),
      );
      for (const m of filtered) {
        m.sender = m.sender_id ? (byId.get(m.sender_id) ?? null) : null;
      }
    }

    // Check mute status for current user
    const { data: muteRow, error: muteError } = await callerDb
      .from("club_member_mutes")
      .select("muted_until")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();
    if (muteError) {
      console.error("[getClubChatMessages] mute lookup error", muteError);
      throw new Error("Could not load club chat mute state");
    }

    const muted = isUserMuted(muteRow);

    const nextCursor =
      filtered.length >= data.limit
        ? filtered[filtered.length - 1].created_at
        : null;

    return {
      status: "ok" as const,
      channel: channel as ClubChatChannel,
      messages: filtered.reverse(), // chronologically ascending for display
      nextCursor,
      isMuted: muted,
      mutedUntil: muteRow?.muted_until ?? null,
    };
  });

/**
 * T-CH04: Send Message with Mute & Rate-Limit Enforcement
 */
export const sendClubChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        body: z
          .string()
          .trim()
          .min(1, "Message cannot be empty")
          .max(2000, "Message cannot exceed 2000 characters"),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Verify membership
    const { data: member } = await (supabaseAdmin as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const { data: club } = await (supabaseAdmin as any)
      .from("clubs")
      .select("owner_id")
      .eq("id", data.clubId)
      .maybeSingle();

    const isMember = !!member || club?.owner_id === userId;
    if (!isMember) {
      throw new Error("You must be an active member of this club to participate in chat.");
    }

    // Verify channel
    const { data: channel } = await (supabaseAdmin as any)
      .from("club_chat_channels")
      .select("id, enabled")
      .eq("club_id", data.clubId)
      .maybeSingle();

    if (!channel || !channel.enabled) {
      throw new Error("Chat is currently disabled for this club.");
    }

    // Check mute
    const { data: mute } = await (supabaseAdmin as any)
      .from("club_member_mutes")
      .select("muted_until")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    if (isUserMuted(mute)) {
      throw new Error(
        `You are muted from posting in this club until ${new Date(
          mute!.muted_until
        ).toLocaleString()}.`
      );
    }

    // Check rate limit: max 5 messages per 10 seconds
    const key = `${data.clubId}:${userId}`;
    const now = Date.now();
    const timestamps = userRateLimits.get(key) ?? [];
    const limitCheck = checkRateLimit(timestamps, now, 5, 10_000);
    if (!limitCheck.allowed) {
      const waitSec = Math.ceil((limitCheck.remainingMs ?? 2000) / 1000);
      throw new Error(`Rate limit exceeded. Please wait ${waitSec}s before sending another message.`);
    }

    // Insert message
    // Insert as the signed-in user so `club_chat_messages_insert` re-verifies
    // sender identity, club membership and the active-mute window in the DB.
    // Same reason as the read path: there is no FK from `club_chat_messages`
    // to `profiles`, so embedding the sender here made PostgREST reject the
    // insert's RETURNING clause and every send failed. The sender is the caller,
    // so their own profile row is readable under RLS — no service role needed.
    const { data: inserted, error } = await (context.supabase as any)
      .from("club_chat_messages")
      .insert({
        channel_id: channel.id,
        sender_id: userId,
        body: data.body,
      })
      .select(
        `
        id,
        channel_id,
        sender_id,
        body,
        deleted_at,
        created_at
      `
      )
      .single();

    if (error || !inserted) {
      console.error("[sendClubChatMessage] insert error", error);
      throw new Error("Failed to send message");
    }

    const { data: selfProfile } = await (context.supabase as any)
      .from("profiles")
      .select("id, display_name, avatar_url")
      .eq("id", userId)
      .maybeSingle();

    // Record timestamp for rate limiting
    timestamps.push(now);
    userRateLimits.set(key, timestamps.filter((t) => t > now - 10_000));

    return {
      success: true as const,
      message: {
        ...(inserted as ClubChatMessage),
        sender: (selfProfile as ClubChatMessage["sender"]) ?? null,
      } as ClubChatMessage,
    };
  });

/**
 * T-CH05: Moderation Mutations (Delete, Mute, Report)
 */
export const deleteClubChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        messageId: z.string().uuid(),
        reason: z.string().trim().min(1, "Reason is required"),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Check admin authority
    const { data: club } = await (supabaseAdmin as any)
      .from("clubs")
      .select("owner_id")
      .eq("id", data.clubId)
      .maybeSingle();

    const { data: membership } = await (supabaseAdmin as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const isAdmin = club?.owner_id === userId || membership?.role === "admin";
    if (!isAdmin) {
      throw new Error("Unauthorized: Only club owners and administrators can delete messages.");
    }

    // Fetch existing message to capture target_id for audit
    const { data: msg } = await (supabaseAdmin as any)
      .from("club_chat_messages")
      .select("sender_id, channel_id")
      .eq("id", data.messageId)
      .maybeSingle();
    if (!msg) {
      throw new Error("Message not found");
    }

    // A message UUID is globally addressable. Verify its channel belongs to
    // the club being moderated before allowing a staff member to mutate it.
    const { data: channel } = await (supabaseAdmin as any)
      .from("club_chat_channels")
      .select("club_id")
      .eq("id", msg.channel_id)
      .maybeSingle();
    if (!channel || channel.club_id !== data.clubId) {
      throw new Error("Message does not belong to this club.");
    }

    // Soft delete as the caller: `club_chat_messages_soft_delete` permits only
    // the sender or a club admin, so moderation authority is DB-enforced too.
    // RLS refusals surface as ZERO affected rows, not an error, so the row
    // count is the authorization signal — without it a denied delete would
    // report success and still write a moderation-log entry.
    const { data: deletedRows, error: delError } = await (context.supabase as any)
      .from("club_chat_messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("channel_id", msg.channel_id)
      .select("id");

    if (delError) {
      throw new Error("Failed to delete message");
    }
    if (!deletedRows || deletedRows.length === 0) {
      throw new Error("Not authorized to delete this message.");
    }

    // Audit log
    await (supabaseAdmin as any).from("club_chat_moderation_logs").insert({
      club_id: data.clubId,
      actor_id: userId,
      target_id: msg?.sender_id ?? null,
      action: "delete_message",
      reason: data.reason,
    });

    return { success: true as const };
  });

export const muteClubMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        targetUserId: z.string().uuid(),
        durationMinutes: z.number().int().min(1).max(10080), // up to 7 days
        reason: z.string().trim().min(1, "Reason is required"),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Check admin authority
    const { data: club } = await (supabaseAdmin as any)
      .from("clubs")
      .select("owner_id")
      .eq("id", data.clubId)
      .maybeSingle();

    const { data: membership } = await (supabaseAdmin as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const isAdmin = club?.owner_id === userId || membership?.role === "admin";
    if (!isAdmin) {
      throw new Error("Unauthorized: Only club owners and administrators can mute members.");
    }

    if (data.targetUserId === userId) {
      throw new Error("You cannot mute yourself.");
    }
    // An admin silencing the owner inverts the club's authority — the owner
    // leaves via ownership transfer, never via mute. The owner may hold no
    // club_members row, so check clubs.owner_id AND the member role.
    if (club?.owner_id === data.targetUserId) {
      throw new Error("The club owner cannot be muted. Transfer ownership first.");
    }
    const { data: targetMember } = await (supabaseAdmin as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", data.targetUserId)
      .maybeSingle();
    if (!targetMember) {
      throw new Error("That user is not a member of this club.");
    }
    if ((targetMember as any)?.role === "owner") {
      throw new Error("The club owner cannot be muted. Transfer ownership first.");
    }

    const mutedUntil = new Date(
      Date.now() + data.durationMinutes * 60 * 1000
    ).toISOString();

    const { error: muteError } = await (supabaseAdmin as any)
      .from("club_member_mutes")
      .upsert({
        club_id: data.clubId,
        user_id: data.targetUserId,
        muted_until: mutedUntil,
      });

    if (muteError) {
      throw new Error("Failed to mute club member");
    }

    // Audit log
    await (supabaseAdmin as any).from("club_chat_moderation_logs").insert({
      club_id: data.clubId,
      actor_id: userId,
      target_id: data.targetUserId,
      action: "mute_member",
      reason: data.reason,
    });

    return { success: true as const, mutedUntil };
  });

export const reportClubChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        messageId: z.string().uuid(),
        reason: z.string().trim().min(1, "Reason is required"),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Verify member of club
    const { data: member } = await (supabaseAdmin as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const { data: club } = await (supabaseAdmin as any)
      .from("clubs")
      .select("owner_id")
      .eq("id", data.clubId)
      .maybeSingle();

    if (!member && club?.owner_id !== userId) {
      throw new Error("You must be an active club member to report messages.");
    }

    // A message UUID is globally addressable. Verify it lives in this club
    // before accepting the report — otherwise a member of club A can file
    // moderation reports against club B's private conversation, polluting
    // its queue (same guard as deleteClubChatMessage).
    const { data: reported } = await (supabaseAdmin as any)
      .from("club_chat_messages")
      .select("sender_id, channel_id, deleted_at")
      .eq("id", data.messageId)
      .maybeSingle();
    if (!reported) {
      throw new Error("Message not found");
    }
    if ((reported as any).deleted_at != null) {
      throw new Error("That message has already been removed.");
    }
    const { data: reportedChannel } = await (supabaseAdmin as any)
      .from("club_chat_channels")
      .select("club_id")
      .eq("id", (reported as any).channel_id)
      .maybeSingle();
    if (!reportedChannel || (reportedChannel as any).club_id !== data.clubId) {
      throw new Error("Message does not belong to this club.");
    }

    const { error } = await (supabaseAdmin as any).from("club_chat_reports").insert({
      message_id: data.messageId,
      reporter_id: userId,
      reason: data.reason,
    });

    if (error) {
      throw new Error("Failed to submit message report");
    }

    return { success: true as const };
  });
