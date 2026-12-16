import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { belongsInMyClubs, isCommunityClub } from "@/lib/club-directory";
import { clubAuthority } from "@/lib/club-authority";
import { sectionState, sectionReason } from "@/lib/club-sections";
import { isMissingRelation } from "@/lib/supabase-errors";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

/**
 * Unauthenticated public preview for a club. Returns name, description, logo
 * and member count — enough to build dynamic head metadata and JSON-LD for
 * SEO crawlers. Used by the club detail route's loader.
 */
/** Club deep links arrive as either a UUID or a vanity slug. */
const UUID_RE_CLUB = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lives in supabase-errors.ts so club-sections.ts can use it without importing
 * this module, which imports club-sections back. Re-exported here because
 * every existing caller — and club-unshipped-migration-reads.test.ts — reads
 * it from this path.
 */
export { isMissingRelation } from "@/lib/supabase-errors";

export const getClubPublicPreview = createServerFn({ method: "GET" })
  // Accepts a UUID or a vanity slug, matching getClubDetail below. The public
  // club page links to /clubs/$clubId with the SLUG at the top of the page and
  // the UUID at the bottom; requiring a UUID here rejected the top one outright
  // — the primary gold "Apply to join" CTA on every indexed club page.
  .inputValidator((d) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const byUuid = UUID_RE_CLUB.test(data.id);
    // banner_url and the sport were missing from this projection, so the
    // public club page — 113 indexed pages, and the surface clubs share to
    // social — could never use the club's own banner as its share image and
    // fell back to a square logo (or nothing). CLUB_LIST_COLUMNS below has
    // always selected both; only this one query was narrow.
    const query = supabaseAdmin
      .from("clubs")
      .select(
        "id, name, slug, description, logo_url, banner_url, region, member_count, sport:sports(slug, name)",
      );
    // Unlisted clubs keep working by their shared link, but must not be
    // enumerable: a numeric/UUID lookup only resolves a public club, while the
    // slug the club was given out with still resolves. Before this, anyone could
    // walk club ids and read the name and description of clubs that were never
    // shared with them.
    const { data: row } = await (byUuid
      ? query.eq("id", data.id).eq("is_public", true).maybeSingle()
      : query.eq("slug", data.id).maybeSingle());
    if (!row) return { found: false as const };
    return {
      found: true as const,
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      logoUrl: row.logo_url,
      bannerUrl: row.banner_url,
      // Supabase returns an embedded to-one relation as an object, but types
      // it as an array in some generated shapes — accept either.
      sportSlug: (Array.isArray(row.sport) ? row.sport[0] : row.sport)?.slug ?? null,
      sportName: (Array.isArray(row.sport) ? row.sport[0] : row.sport)?.name ?? null,
      region: row.region,
      memberCount: row.member_count,
    };
  });

const slugRe = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;
// The column list the browse rails read.
//
// `listing_kind` is projected because the CARD needs it, not just the filter: a
// directory hub is owned by nobody, so it must not wear an OWNER badge.
//
// The PRE_LISTING_KIND twin exists for exactly one caller: the 42703 fallback,
// which runs when `listing_kind` does not exist. Selecting the missing column
// there would make the fallback fail with the same error it exists to survive.
const CLUB_LIST_COLUMNS_PRE_LISTING_KIND =
  "id, name, slug, logo_url, banner_url, region, city, member_count, sport_id, is_recruiting, featured, description, reliability_pct, sport:sports(id, slug, name)";

const CLUB_LIST_COLUMNS =
  "id, name, slug, logo_url, banner_url, region, city, member_count, sport_id, is_recruiting, featured, description, reliability_pct, listing_kind, join_policy, sport:sports(id, slug, name)";

/**
 * T124 / FR-113: duplicate club name check. Called by the club wizard
 * when the user reaches the review step so the duplicate is caught
 * BEFORE the final submit, not after.
 */
export const checkClubNameUnique = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ name: z.string().min(2).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { data: match } = await supabaseAdmin
      .from("clubs")
      .select("id", { count: "exact", head: true })
      .ilike("name", data.name.trim());
    return { taken: (match as unknown as number) > 0 };
  });

export const createClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().min(2).max(60),
        slug: z.string().regex(slugRe),
        sport_id: z.string().uuid().nullable().optional(),
        description: z.string().max(1000).optional(),
        region: z.string().max(80).optional(),
        logo_url: z.string().url().optional().nullable(),
        banner_url: z.string().url().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // ── Tier limit (fail-CLOSED, authoritative). ────────────────────────
    // free → max 1, pro (clubs.three) → max 3, elite (clubs.unlimited) → ∞.
    const { hasPerk } = await import("@/lib/membership-perks");
    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: club limit refused until membership is verified (${tierResult.reason})`,
      );
    }
    const tier = tierResult.tier;
    // Only clubs you actually RUN count against the limit. The ~113 public
    // directory hubs carry an owner_id too — whoever seeded them — and counting
    // those locked that account out of creating a single real club forever.
    // Same rule joinClub already uses: a directory hub is nobody's club.
    const { count: ownedCount } = await (supabase as any)
      .from("clubs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .eq("listing_kind", "community");
    const owned = ownedCount ?? 0;
    const limit = hasPerk(tier, "clubs.unlimited")
      ? Infinity
      : hasPerk(tier, "clubs.three")
        ? 3
        : 1;
    if (owned >= limit) {
      const next =
        limit === 1
          ? "Upgrade to Pro to run up to 3 clubs, or Elite for unlimited."
          : "Upgrade to Elite for unlimited clubs.";
      throw new Error(`You've reached your club limit (${owned}/${limit}). ${next}`);
    }

    const { data: club, error } = await supabase
      .from("clubs")
      .insert({
        name: data.name,
        slug: data.slug,
        sport_id: data.sport_id ?? null,
        description: data.description ?? null,
        region: data.region ?? null,
        logo_url: data.logo_url ?? null,
        banner_url: data.banner_url ?? null,
        owner_id: userId,
        listing_kind: "community",
      })
      .select("id, slug")
      .single();
    if (error) throw new Error(error.message);
    return club;
  });

/** Best-effort audit logger for club mutations. Never throws, never blocks. */
async function auditSafe(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (e) {
    console.warn("[clubs.audit] failed", e);
  }
}

/**
 * S-X27..S-X30: Owner and admin club updater.
 * Gated to owner of community club or club_members with role 'owner' | 'admin'.
 * Slug is explicitly frozen to preserve URLs and SEO stability.
 * Writes audit log entry with before/after snapshots.
 */
export const updateClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        name: z.string().trim().min(2).max(60).optional(),
        sport_id: z.string().uuid().nullable().optional(),
        description: z.string().max(1000).nullable().optional(),
        region: z.string().max(80).nullable().optional(),
        logo_url: z.string().url().nullable().optional(),
        banner_url: z.string().url().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Fetch existing club row
    const { data: club, error: clubErr } = await (supabase as any)
      .from("clubs")
      .select("id, name, slug, owner_id, listing_kind, sport_id, description, region, logo_url, banner_url")
      .eq("id", data.clubId)
      .maybeSingle();

    if (clubErr || !club) throw new Error("Club not found");

    // Authorization: caller must be owner of a community club OR hold admin/owner role in club_members
    const isOwner = isCommunityClub(club) && club.owner_id === userId;
    const { data: memberRow } = await (supabase as any)
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();

    const isAdmin = memberRow?.role === "owner" || memberRow?.role === "admin";
    if (!isOwner && !isAdmin) {
      throw new Error("Only club owners and admins can edit this club");
    }

    // Slug is frozen by design: never updated to preserve permanent deep links and SEO URLs.
    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (data.name !== undefined) updates.name = data.name;
    if (data.sport_id !== undefined) updates.sport_id = data.sport_id;
    if (data.description !== undefined) updates.description = data.description;
    if (data.region !== undefined) updates.region = data.region;
    if (data.logo_url !== undefined) updates.logo_url = data.logo_url;
    if (data.banner_url !== undefined) updates.banner_url = data.banner_url;

    const { data: updatedClub, error: updateErr } = await (supabase as any)
      .from("clubs")
      .update(updates)
      .eq("id", data.clubId)
      .select("id, name, slug, sport_id, description, region, logo_url, banner_url, updated_at")
      .single();

    if (updateErr) throw new Error(updateErr.message);

    await auditSafe({
      actorUserId: userId,
      action: "club.update",
      targetTable: "clubs",
      targetId: data.clubId,
      before: club,
      after: updatedClub,
      metadata: { fields: Object.keys(updates).filter((k) => k !== "updated_at") },
    });

    return updatedClub;
  });

/**
 * The door a club can actually close.
 *
 * `clubs.is_recruiting` has existed since migration 20260510145948 and is shown
 * everywhere — the "Recruiting" pill on every ClubCard, "· recruiting" on the
 * public club page, the generated club summary. Nothing ever read it on the way
 * in and nothing could ever set it, so it was `true` for every club forever: a
 * badge that carried no information, and a club with no way to stop strangers
 * walking in. Closing recruitment now actually closes the door.
 */
export const CLUB_NOT_RECRUITING_MESSAGE =
  "This club isn't taking new members right now. Ask an organiser for an invite.";

/** A request-only club is joined through club_join_requests, not directly. */
export const CLUB_REQUEST_REQUIRED_MESSAGE =
  "This club approves new members. Send a request instead.";

/** Admission is controlled by join_policy; paid plans sell optional perks. */
export async function assertClubOpenForJoin(supabase: any, clubId: string): Promise<void> {
  const { data: gate, error } = await supabase
    .from("clubs")
    .select("is_recruiting, join_policy")
    .eq("id", clubId)
    .maybeSingle();
  if (error) throw new Error(`Club admission could not be checked: ${error.message}`);
  if (!gate) throw new Error("Club not found");
  if (gate.is_recruiting === false || gate.join_policy === "closed") {
    throw new Error(CLUB_NOT_RECRUITING_MESSAGE);
  }
  if (gate.join_policy === "request") throw new Error(CLUB_REQUEST_REQUIRED_MESSAGE);
  if (gate.join_policy !== "open") throw new Error("Club admission policy is unavailable");
}

export const joinClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Checked server-side, not just hidden in the UI — the button is not the
    // boundary. RLS enforces the same invariant (migration
    // 20260924120000: direct self-insert is open+recruiting member rows
    // only), so this gate and the database cannot drift apart.
    await assertClubOpenForJoin(supabase, data.clubId);

    const { error } = await supabase
      .from("club_members")
      .insert({ club_id: data.clubId, user_id: userId, role: "member" });
    if (error && error.code !== "23505") throw new Error(error.message);
    if (error?.code === "23505") return { ok: true };

    // Notify owner + admins of the new member (push + email fallback).
    try {
      // Cast: the generated types are produced from a schema snapshot that
      // predates migration 20260828140000, so `listing_kind` is not in them yet
      // and the whole select resolves to SelectQueryError. Same cast the browse
      // filters above already use.
      const { data: club } = await (supabaseAdmin.from("clubs") as any)
        .select("name, owner_id, listing_kind")
        .eq("id", data.clubId)
        .maybeSingle();
      // A directory hub is nobody's club. Notifying its owner_id on every join
      // would push "someone joined, tap to welcome them" to the person who
      // merely seeded ~113 public pages -- for every stranger joining any of
      // them, forever, with no action he could take. There is no one to tell.
      const isHub = (((club as any)?.listing_kind ?? "directory") as string) !== "community";
      if (isHub) return { ok: true };
      const { data: admins } = await supabaseAdmin
        .from("club_members")
        .select("user_id, role")
        .eq("club_id", data.clubId)
        .in("role", ["admin", "owner"]);
      const recipientSet = new Set<string>();
      if (club?.owner_id) recipientSet.add(club.owner_id as string);
      for (const a of admins ?? []) if (a.user_id) recipientSet.add(a.user_id as string);
      recipientSet.delete(userId);
      const recipients = Array.from(recipientSet);
      if (recipients.length > 0) {
        const { data: joiner } = await supabaseAdmin
          .from("profiles")
          .select("display_name")
          .eq("id", userId)
          .maybeSingle();
        const joinerName = (joiner as any)?.display_name ?? "A new member";
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: recipients,
          category: "clubs",
          title: `${joinerName} joined ${club?.name ?? "your club"}`,
          body: "Tap to welcome them.",
          url: `/clubs/${data.clubId}`,
          source: "clubs.joinClub",
          event: "club_member_joined",
          dedupeKey: `club_member_joined:${data.clubId}:${userId}`,
        });
      }
    } catch (e) {
      console.warn("[joinClub] notify failed", (e as Error).message);
    }
    return { ok: true };
  });

export const leaveClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("club_members")
      .delete()
      .eq("club_id", data.clubId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const logAudit = async (outcome: "success" | "blocked" | "error", reason?: string) => {
      try {
        await supabaseAdmin.from("club_delete_audit").insert({
          user_id: userId,
          club_id: data.clubId,
          outcome,
          reason: reason ?? null,
        });
      } catch (e) {
        console.error("[deleteClub] audit log failed", e);
      }
    };

    const { data: club, error: lookupError } = await supabase
      .from("clubs")
      .select("id, owner_id")
      .eq("id", data.clubId)
      .maybeSingle();
    if (lookupError) {
      await logAudit("error", lookupError.message);
      throw new Error(lookupError.message);
    }
    if (!club || club.owner_id !== userId) {
      await logAudit("blocked", "not owner");
      throw new Error("You can only delete clubs you own.");
    }

    const { error, count } = await supabase
      .from("clubs")
      .delete({ count: "exact" })
      .eq("id", data.clubId)
      .eq("owner_id", userId);
    if (error) {
      await logAudit("error", error.message);
      throw new Error(error.message);
    }
    if (count !== 1) {
      await logAudit("error", `unexpected count=${count}`);
      throw new Error("Club delete was not completed.");
    }
    await logAudit("success");
    return { ok: true, deletedClubId: data.clubId };
  });

async function attachDivisions(supabase: any, rows: any[]): Promise<any[]> {
  const ids = Array.from(new Set(rows.map((r) => r?.id).filter(Boolean)));
  if (ids.length === 0) return rows;
  const { data: rankings } = await supabase
    .from("club_rankings")
    .select("club_id, current_division")
    .in("club_id", ids);
  const byClub = new Map<string, string | null>();
  for (const r of rankings ?? []) {
    if (!r?.club_id) continue;
    const existing = byClub.get(r.club_id as string);
    if (!existing && r.current_division) {
      byClub.set(r.club_id as string, r.current_division as string);
    }
  }
  return rows.map((r) => ({
    ...r,
    current_division: byClub.get(r?.id) ?? null,
  }));
}

/**
 * Attach each club's next scheduled session in ONE query, not one per club.
 *
 * A club card without this shows a member count and nothing else, so a chapter
 * that plays every Tuesday looks identical to one that has run nothing since it
 * was created — which is most of what made the tab feel dead. An upcoming
 * fixture is the only card signal that proves a club is alive.
 *
 * Reads through the CALLER's client, never supabaseAdmin: RLS decides which
 * sessions this user may see, so a members-only club session never leaks to a
 * stranger browsing Explore. Private sessions are excluded outright.
 *
 * A failure here degrades to "no session" rather than throwing — a decorative
 * card signal must never be able to take the whole tab down.
 */
async function attachNextSession(supabase: any, rows: any[]): Promise<any[]> {
  const ids = Array.from(new Set(rows.map((r) => r?.id).filter(Boolean)));
  if (ids.length === 0) return rows;
  const nowIso = new Date().toISOString();
  const { data: sessions, error } = await supabase
    .from("sessions")
    .select("id, club_id, title, start_at")
    .in("club_id", ids)
    .eq("status", "scheduled")
    .neq("visibility", "private")
    .gte("start_at", nowIso)
    .order("start_at", { ascending: true })
    .limit(200);
  if (error) return rows.map((r) => ({ ...r, next_session: null }));

  // Ordered ascending, so the first row seen for a club is its earliest.
  const byClub = new Map<string, { id: string; title: string; start_at: string }>();
  for (const s of sessions ?? []) {
    const clubId = s?.club_id as string | null;
    if (!clubId || byClub.has(clubId)) continue;
    byClub.set(clubId, {
      id: s.id as string,
      title: (s.title as string) ?? "",
      start_at: s.start_at as string,
    });
  }
  return rows.map((r) => ({ ...r, next_session: byClub.get(r?.id) ?? null }));
}

export const listMyClubs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: mems, error } = await supabase
      .from("club_members")
      // Projection gap: this selected neither `city` nor the sport, so a club
      // you had JOINED rendered with less on its card than the same club did in
      // Explore — no sport badge, and a state name where the browse rail showed
      // a city. Every field the card reads is projected here.
      .select(
        "role, club:clubs(id, name, slug, logo_url, banner_url, region, city, member_count, is_recruiting, featured, reliability_pct, listing_kind, sport:sports(id, slug, name))",
      )
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    // "Mine" means the communities you are part of. The owner saw ~113 clubs
    // here he had never joined: he created the seed rows, and
    // `trg_clubs_after_insert` writes the creator a `club_members` row with
    // role 'owner' for every club.
    //
    // So drop exactly that -- an 'owner' membership on a DIRECTORY hub -- and
    // nothing else. A hub you genuinely joined arrives with role 'member' and
    // stays in Mine, which is the whole point of a public meeting hub: anyone
    // can join it. Filtering all hubs out would have quietly broken that.
    //
    // Fixing it in the DATA is not available: `clubs.owner_id` is
    // `not null references auth.users(id)`, so a hub cannot be owned by nobody,
    // and `is_club_admin` authorises on it.
    //
    // NULL counts as a hub, matching `isDirectoryHub` and the server-side
    // filter in listClubs: every row written before migration 20260828140000
    // is a seed hub.
    const rows = (mems ?? [])
      .filter((m) => m.club)
      .filter((m) => belongsInMyClubs({ role: m.role, listing_kind: (m.club as any).listing_kind }))
      .map((m) => ({ ...(m.club as object), role: m.role })) as any[];
    return attachNextSession(supabase, await attachDivisions(supabase, rows));
  });

/**
 * Browse clubs you could join.
 *
 * This read from `club_members` filtered to the caller — the same query as
 * `listMyClubs` — so despite its name, its filters and its call site, it only
 * ever returned clubs you had ALREADY joined. Searching for a club you were not
 * in returned nothing, which means club discovery did not exist anywhere in the
 * app. The owner saw 113 clubs only because he created them all and the
 * `trg_clubs_after_insert` trigger makes the creator a member; every other user
 * opened the Clubs tab to an empty list.
 *
 * It now queries `clubs` directly, and excludes directory pages: those ~113 rows
 * are indexable landing pages for well-known clubs, not communities anyone can
 * join. Their pages keep serving — only the in-app browse list changes, because
 * a user opening this tab is looking for somewhere to actually play.
 */
export const listClubs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        search: z.string().max(80).optional(),
        sport_id: z.string().uuid().optional(),
        region: z.string().max(80).optional(),
        city: z.string().max(80).optional(),
        /** "community" (default) is joinable clubs; "directory" is the SEO index. */
        kind: z.enum(["community", "directory", "all"]).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    let q = supabase
      .from("clubs")
      .select(CLUB_LIST_COLUMNS)
      .eq("is_public", true)
      .eq("suspended", false);

    const kind = data.kind ?? "community";
    if (kind !== "all") {
      // Rows written before the listing_kind migration are NULL. A NULL is a
      // pre-existing seed row, so it belongs with "directory" — treating it as
      // community would put the 113 SEO pages straight back into the tab.
      // Cast: `listing_kind` ships in migration 20260828140000 and the generated
      // types are produced from the live schema, so it is not in them until the
      // owner applies it. The 42703 fallback below covers that window.
      if (kind === "community") q = (q as any).eq("listing_kind", "community");
      else q = (q as any).or("listing_kind.eq.directory,listing_kind.is.null");
    }

    if (data.search) q = q.ilike("name", `%${data.search}%`);
    if (data.sport_id) q = q.eq("sport_id", data.sport_id);
    if (data.region) q = q.eq("region", data.region);
    if (data.city) q = q.ilike("city", data.city);

    // The directory is a bounded catalogue of ~113 seeded hubs; the browse rail
    // is an open-ended list people keep adding to. One shared `.limit(60)`
    // silently made 53 hubs unreachable -- and because the city and sport
    // filter pills are derived from the rows that came back, whole cities
    // disappeared with no control left that could reach them. The count line
    // read "60 LISTED" while the database held 113.
    //
    // If the directory ever grows past this cap, the answer is paging, not a
    // bigger number: raising it again would hide the problem for another year.
    const limit = kind === "directory" ? 200 : 60;
    const { data: rows, error } = await q.order("member_count", { ascending: false }).limit(limit);
    if (error) {
      // Before the migration lands, `listing_kind` does not exist and the whole
      // query is rejected (42703). Fall back to an unfiltered browse rather
      // than showing the user an error — discovery still beats nothing.
      if ((error as any).code === "42703") {
        const { data: fallback } = await supabase
          .from("clubs")
          // NOT CLUB_LIST_COLUMNS: that list now contains `listing_kind`, which is
          // the very column whose absence sent us here. Reusing it would make
          // the fallback fail with the same 42703 it exists to survive.
          .select(CLUB_LIST_COLUMNS_PRE_LISTING_KIND)
          .eq("is_public", true)
          .eq("suspended", false)
          .order("member_count", { ascending: false })
          .limit(60);
        return attachNextSession(
          supabase,
          await attachDivisions(supabase, (fallback ?? []) as any[]),
        );
      }
      throw new Error(error.message);
    }
    return attachNextSession(supabase, await attachDivisions(supabase, (rows ?? []) as any[]));
  });

export const getClubDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  // Accepts either a club UUID (legacy `/clubs/<uuid>`) or a vanity slug
  // (premium `/club/<slug>`). Both deep-link surfaces resolve to the same
  // club record so shared canonical URLs always land correctly in-app.
  .inputValidator((d) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const isUuid = UUID_RE_CLUB.test(data.id);
    const lookupQuery = supabase.from("clubs").select("*, sport:sports(id, slug, name)");
    const { data: club, error: clubErr } = await (isUuid
      ? lookupQuery.eq("id", data.id).maybeSingle()
      : lookupQuery.eq("slug", data.id).maybeSingle());

    // A rejected club read is not a missing club. Throwing "Club not found" on
    // an RLS rejection told the viewer the club does not exist, which is the
    // Principle V failure at the top of the page rather than inside a section.
    if (clubErr) throw new Error("Club could not be loaded");
    if (!club) throw new Error("Club not found");
    const clubUuid = (club as { id: string }).id;

    // Every read below keeps its error. Destructuring `{ data }` and rendering
    // `data ?? []` made an RLS rejection look like a club with nothing in it —
    // see club-sections.ts and Constitution Principle V.
    const [
      membersRes,
      announcementsRes,
      sessionsRes,
      rankingsRes,
      sponsorRowsRes,
      tournamentsRes,
      leaguesRes,
      whatsappRowsRes,
      plansRowsRes,
      teamsRes,
      clubChatRes,
      honoursRes,
      organiserRes,
    ] = await Promise.all([
      supabase
        .from("club_members")
        .select(
          "user_id, role, joined_at, profiles:profiles(display_name, avatar_url, display_tier)",
        )
        .eq("club_id", clubUuid),
      supabase
        .from("club_announcements")
        .select("*")
        .eq("club_id", clubUuid)
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("sessions")
        // fee_cents/currency travel with the card: a Malaysian futsal club
        // sells a spot ("RM13 a head"), and a club-page card that shows the
        // time, the venue and the spots but not the price is missing the one
        // number a player checks before tapping in.
        .select("id, title, start_at, venue_name, capacity, fee_cents, currency")
        .eq("club_id", clubUuid)
        // Upcoming means upcoming: a cancelled session is not a future game.
        .neq("status", "cancelled")
        .gte("start_at", new Date().toISOString())
        .order("start_at", { ascending: true })
        .limit(10),
      supabase
        .from("club_rankings")
        .select(
          "user_id, points, wins, losses, mvp_count, current_division, profiles:profiles(display_name, avatar_url)",
        )
        .eq("club_id", clubUuid)
        .order("points", { ascending: false })
        .limit(20),

      supabase
        .from("club_sponsors")
        .select("sponsor:sponsors(id, name, logo_url, website, tier)")
        .eq("club_id", clubUuid),
      supabase
        .from("tournaments")
        .select("id, name, status, starts_at, ends_at")
        .eq("club_id", clubUuid)
        .order("starts_at", { ascending: false })
        .limit(20),
      supabase
        .from("leagues")
        .select("id, name, slug, status, format, sport")
        .eq("club_id", clubUuid)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("whatsapp_groups")
        .select("id, name, invite_url, verified")
        .eq("sport_id", (club as any).sport_id ?? "00000000-0000-0000-0000-000000000000")
        .eq("region", (club as any).region ?? "__none__")
        .limit(3),
      supabase
        .from("club_membership_plans")
        .select("id, name, fee_cents, currency, period, active")
        .eq("club_id", clubUuid)
        .eq("active", true)
        .order("fee_cents", { ascending: true }),
      (async () => {
        // Deliberately read through SECURITY DEFINER RPC `list_public_league_teams`.
        // `league_teams` base table SELECT policy is `captain_user_id = auth.uid()`,
        // so a direct query returns 0 rows for non-captains (including members,
        // visitors, and the club owner).
        const { data: teamRows, error: teamErr } = await (supabase as any).rpc(
          "list_public_league_teams",
          {},
        );
        if (teamErr) return { data: null, error: teamErr };
        const matchingTeams = ((teamRows ?? []) as any[])
          .filter((t) => t.club_id === clubUuid)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .slice(0, 20);

        if (matchingTeams.length === 0) {
          return { data: [], error: null };
        }

        const seasonIds = Array.from(
          new Set(matchingTeams.map((t) => t.season_id).filter(Boolean)),
        );
        let seasonsMap: Record<string, any> = {};
        if (seasonIds.length > 0) {
          const { data: seasonsData, error: seasonsErr } = await (supabase as any)
            .from("league_seasons")
            .select("id, name, league:leagues(id, name)")
            .in("id", seasonIds);
          if (!seasonsErr && seasonsData) {
            for (const s of seasonsData as any[]) {
              seasonsMap[s.id] = s;
            }
          }
        }

        const joinedTeams = matchingTeams.map((t) => {
          const season = seasonsMap[t.season_id];
          return {
            id: t.id,
            name: t.name,
            status: t.status,
            season_id: t.season_id,
            season: season
              ? {
                  id: season.id,
                  name: season.name,
                  league: season.league ? { id: season.league.id, name: season.league.name } : null,
                }
              : null,
          };
        });

        return { data: joinedTeams, error: null };
      })(),
      ((supabase as any)
        .from("club_chat_channels")
        .select("id, enabled")
        .eq("club_id", clubUuid)
        .maybeSingle() as Promise<{ data: { id: string; enabled: boolean } | null; error: unknown }>),
      supabase
        .from("club_honours")
        .select("*")
        .eq("club_id", clubUuid)
        .order("awarded_at", { ascending: false })
        .limit(20),
      // Who runs this club. Every app a player has used before names the
      // organiser on the club page; ours showed roles and counts but nobody's
      // name. Read from clubs.owner_id (the owning record), not from a
      // club_members row: an owner need not have one.
      supabase
        .from("profiles")
        .select("id, display_name, avatar_url, display_tier")
        .eq("id", (club as any).owner_id ?? "00000000-0000-0000-0000-000000000000")
        .maybeSingle(),
    ]);

    const members = membersRes.data;
    const announcements = announcementsRes.data;
    const sessions = sessionsRes.data;
    const rankings = rankingsRes.data;
    const sponsorRows = sponsorRowsRes.data;
    const tournaments = tournamentsRes.data;
    const leagues = leaguesRes.data;
    const whatsappRows = whatsappRowsRes.data;
    const plansRows = plansRowsRes.data;
    const teamsRows = teamsRes.data;

    const myMember = (members ?? []).find((m) => m.user_id === userId);
    const currentDivision =
      (rankings ?? []).find((r: any) => r?.current_division)?.current_division ?? null;

    // Authority is decided once, from the owning record (Principle VIII). A
    // rejected membership read yields "indeterminate" rather than quietly
    // demoting the owner of the club to a stranger at its door.
    const authority = clubAuthority({
      club: club as { owner_id?: string | null; listing_kind?: string | null },
      viewerId: userId ?? null,
      meRole: (myMember?.role as string | null) ?? null,
      clubReadOk: true,
      membershipReadOk: !membersRes.error,
    });

    const clubChatState = (() => {
      if (clubChatRes.error) return sectionState(clubChatRes);
      if (clubChatRes.data && (clubChatRes.data as any).enabled === false) {
        return "unavailable" as const;
      }
      return "ready" as const;
    })();
    const clubChatReason = (() => {
      if (clubChatRes.error) return sectionReason(clubChatRes);
      if (clubChatRes.data && (clubChatRes.data as any).enabled === false) {
        return "restricted" as const;
      }
      return null;
    })();

    return {
      club: { ...(club as object), current_division: currentDivision },
      // The named person in charge, for the club page header strip.
      organiser: (organiserRes as any)?.data ?? null,
      members: members ?? [],
      announcements: announcements ?? [],
      sessions: sessions ?? [],
      rankings: rankings ?? [],
      sponsors: (sponsorRows ?? []).map((r) => r.sponsor),
      tournaments: tournaments ?? [],
      leagues: leagues ?? [],
      whatsapp: whatsappRows ?? [],
      plans: plansRows ?? [],
      honours: honoursRes.data ?? [],
      teams: ((teamsRows ?? []) as any[]).map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        season_id: t.season_id,
        season_name: t.season?.name ?? null,
        league_name: t.season?.league?.name ?? null,
        league_id: t.season?.league?.id ?? null,
      })),
      // Kept for the manage and room routes, which read it directly. New
      // surfaces should read `authority` instead — it is the one that knows
      // about owner_id and about a read that failed.
      meRole: myMember?.role ?? null,
      authority,
      // Per-section state, so the UI can tell "none yet" from "couldn't load".
      // The arrays above stay exactly as they were for existing callers.
      sections: {
        members: sectionState(membersRes),
        announcements: sectionState(announcementsRes),
        sessions: sectionState(sessionsRes),
        rankings: sectionState(rankingsRes),
        sponsors: sectionState(sponsorRowsRes),
        tournaments: sectionState(tournamentsRes),
        leagues: sectionState(leaguesRes),
        whatsapp: sectionState(whatsappRowsRes),
        plans: sectionState(plansRowsRes),
        teams: sectionState(teamsRes),
        club_chat: clubChatState,
        honours: sectionState(honoursRes),
      },
      sectionReasons: {
        members: sectionReason(membersRes),
        announcements: sectionReason(announcementsRes),
        sessions: sectionReason(sessionsRes),
        rankings: sectionReason(rankingsRes),
        sponsors: sectionReason(sponsorRowsRes),
        tournaments: sectionReason(tournamentsRes),
        leagues: sectionReason(leaguesRes),
        whatsapp: sectionReason(whatsappRowsRes),
        plans: sectionReason(plansRowsRes),
        teams: sectionReason(teamsRes),
        club_chat: clubChatReason,
        honours: sectionReason(honoursRes),
      },
    };
  });

export const postAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        title: z.string().min(2).max(100),
        body: z.string().max(2000).optional(),
        pinned: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Authorize from the owning record AND the membership row — an owner
    // recognised via `clubs.owner_id` (no `club_members` row) is still the
    // owner at the composer, matching clubAuthority on the club page.
    const { data: clubRow } = await supabaseAdmin
      .from("clubs")
      .select("owner_id, listing_kind")
      .eq("id", data.clubId)
      .maybeSingle();
    const { data: memberRecord } = await supabaseAdmin
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", userId)
      .maybeSingle();
    const { canPostClubAnnouncement } = await import("@/lib/club-announcement-auth");
    const allowed = canPostClubAnnouncement({
      club: clubRow as { owner_id?: string | null; listing_kind?: string | null } | null,
      viewerId: userId,
      memberRole: ((memberRecord as any)?.role as string | null) ?? null,
    });
    if (!allowed) {
      throw new Error("Only club captains and vice-captains can post announcements.");
    }

    const { data: inserted, error } = await supabase
      .from("club_announcements")
      .insert({
        club_id: data.clubId,
        author_id: userId,
        title: data.title,
        body: data.body ?? null,
        pinned: !!data.pinned,
      })
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    const announcementId = (inserted as any)?.id as string | undefined;

    // T002: Write audit row to admin_audit_log
    try {
      const { recordAdminAudit } = await import("@/lib/admin-audit.server");
      await recordAdminAudit({
        actorId: userId,
        action: "club.announcement_created",
        resourceType: "club_announcements",
        resourceId: announcementId,
        metadata: {
          clubId: data.clubId,
          title: data.title,
          pinned: !!data.pinned,
        },
      });
    } catch (auditErr) {
      console.warn("[postAnnouncement] audit log failed", auditErr);
    }

    // Notify all club members (except the author) via the full pipeline.
    try {
      const [{ data: members }, { data: club }] = await Promise.all([
        supabaseAdmin.from("club_members").select("user_id").eq("club_id", data.clubId),
        supabaseAdmin.from("clubs").select("name").eq("id", data.clubId).maybeSingle(),
      ]);
      const recipients: string[] = Array.from(
        new Set(
          ((members ?? []) as Array<{ user_id: string }>)
            .map((m) => m.user_id)
            .filter((id): id is string => !!id && id !== userId),
        ),
      );
      if (recipients.length) {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: recipients,
          category: "clubs",
          title: `${(club as any)?.name ?? "Your club"} · ${data.title}`,
          body: data.body ?? "New announcement from your club.",
          url: `/clubs/${data.clubId}`,
          source: "clubs.postAnnouncement",
          event: "club_announcement",
          dedupeKey: announcementId ? `club_announcement:${announcementId}` : null,
        });
      }
    } catch (e) {
      console.warn("[postAnnouncement] notify failed", (e as Error).message);
    }
    return { ok: true };
  });

export const deleteAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // RLS ("club_announcements delete admin") restricts deletes to club admins,
    // so a non-admin's delete matches 0 rows and returns no error. Fail closed
    // on that silent no-op instead of reporting a false success — matching the
    // count-guarded pattern used by deleteClub / updateMemberRole in this file.
    const { error, count } = await supabase
      .from("club_announcements")
      .delete({ count: "exact" })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (!count) {
      throw new Error("You can only delete announcements in clubs you administer.");
    }
    return { ok: true };
  });

export const updateMemberRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        userId: z.string().uuid(),
        // Only admin ("vice-captain") <-> member here. Minting an owner is an
        // ownership transfer — a separate, deliberate flow — and must never
        // happen through a role toggle, so "owner" is not an accepted target.
        role: z.enum(["admin", "member"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Never let the club owner be re-roled through this path. is_club_admin()
    // is derived from club_members.role, so demoting the owner would strip
    // their control of the club — a coup vector, since RLS ("club_members
    // admins manage") lets ANY club admin update ANY member row. Guard the
    // owner explicitly before touching the row.
    const { data: target, error: lookupError } = await supabase
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", data.userId)
      .maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (target?.role === "owner") {
      throw new Error("The club owner's role cannot be changed here.");
    }
    // RLS already restricts UPDATE to club admins / platform admins. Ask for an
    // exact count so an RLS-denied caller (or a non-existent membership) fails
    // closed instead of receiving a fabricated { ok: true } for zero rows.
    const { error, count } = await supabase
      .from("club_members")
      .update({ role: data.role }, { count: "exact" })
      .eq("club_id", data.clubId)
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    if (count !== 1) {
      throw new Error("You can only manage roles in clubs you administer.");
    }
    return { ok: true };
  });

/**
 * Transfer club ownership to another member. Delegates to the atomic
 * SECURITY DEFINER RPC `transfer_club_ownership`, which verifies the caller is
 * the current owner, flips both roles (old owner -> admin, target -> owner),
 * updates clubs.owner_id, and writes an audit row — all in one transaction.
 * Requires migration 20260822020000 in prod (else the RPC surfaces PGRST202).
 */
/**
 * Open or close a club's door. Owner / club admin only — enforced by the
 * "clubs update owner/admin" RLS policy, with an exact count so an RLS-denied
 * caller fails closed instead of getting a fabricated { ok: true }.
 */
export const setClubRecruiting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), isRecruiting: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error, count } = await supabase
      .from("clubs")
      .update({ is_recruiting: data.isRecruiting }, { count: "exact" })
      .eq("id", data.clubId);
    if (error) throw new Error(error.message);
    if (count !== 1) {
      throw new Error("You can only change recruitment for clubs you administer.");
    }
    return { ok: true, isRecruiting: data.isRecruiting };
  });

export const transferClubOwnership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), newOwnerId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // `as never`: the RPC lands in generated types only after migration
    // 20260822020000 is applied (mirrors create_session_with_host_participant).
    const { error } = await supabase.rpc(
      "transfer_club_ownership" as never,
      {
        _club_id: data.clubId,
        _new_owner: data.newOwnerId,
      } as never,
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Expel a member from a club. Club owners/admins only (enforced by the
 * "club_members self leave" RLS policy, which lets an admin delete any member
 * row). The club owner can never be removed — that would orphan the club, since
 * clubs.owner_id is NOT NULL. Fail-closed on zero affected rows.
 */
export const removeClubMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), userId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: target, error: lookupError } = await supabase
      .from("club_members")
      .select("role")
      .eq("club_id", data.clubId)
      .eq("user_id", data.userId)
      .maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (!target) throw new Error("That member is not in this club.");
    if (target.role === "owner") {
      throw new Error("The club owner cannot be removed.");
    }
    const { error, count } = await supabase
      .from("club_members")
      .delete({ count: "exact" })
      .eq("club_id", data.clubId)
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    if (count !== 1) {
      throw new Error("You can only remove members from clubs you administer.");
    }
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// Club social links & sponsor board (migration 20260824160500)
// ═══════════════════════════════════════════════════════════════════════════

/** Assert the caller is an owner/admin of the club; throws otherwise. */
async function assertClubAdmin(supabase: any, clubId: string, userId: string) {
  const { data: member } = await supabase
    .from("club_members")
    .select("role")
    .eq("club_id", clubId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member || !["owner", "admin"].includes(member.role)) {
    throw new Error("Only club owners and admins can manage this section.");
  }
}

const httpUrl = z
  .string()
  .trim()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), {
    message: "Must be an http(s) URL",
  });

const SOCIAL_PLATFORMS = [
  "instagram",
  "tiktok",
  "youtube",
  "x",
  "facebook",
  "whatsapp",
  "telegram",
  "website",
] as const;

// ── Typed shapes for the post-migration club surfaces (20260824160500) ──────
// The generated Supabase types won't include these tables until the owner
// applies the migration + regenerates. Until then every query goes through an
// untyped client cast, and THESE interfaces are the single source of truth for
// the row shapes — when types regenerate, swap `as any` for the typed client
// and delete nothing else.

export interface ClubSocialLink {
  id: string;
  platform: string;
  url: string;
  is_public: boolean;
}

export interface ClubSponsorBoardEntry {
  id: string;
  name: string;
  tier: string;
  logo_url: string | null;
  link_url: string | null;
  display_order: number;
}

export const listClubSocialLinks = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    // Public read path. It reads through the service-role client, which bypasses
    // RLS, so the is_public filter has to be here: relying on RLS was the bug -
    // this endpoint returned links a club had marked non-public. Managers read
    // the full set through their own authorised path.
    // `as any`: table lands in generated types only after migration
    // 20260824160500 is applied (mirrors transfer_club_ownership pattern).
    const admin = supabaseAdmin as any;
    const { data: rows, error } = await admin
      .from("club_social_links")
      .select("id, platform, url, is_public")
      .eq("club_id", data.clubId)
      .eq("is_public", true)
      .order("created_at", { ascending: true });
    // Until migration 20260824160500 is applied the table does not exist and
    // Postgres answers 42P01. A club with no social links and a club whose
    // table has not shipped look identical to a visitor, so degrade to empty
    // rather than failing the whole club page section.
    if (error) {
      if (isMissingRelation(error)) return { links: [] as ClubSocialLink[] };
      throw new Error(error.message);
    }
    return { links: (rows ?? []) as ClubSocialLink[] };
  });

export const upsertClubSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        platform: z.enum(SOCIAL_PLATFORMS),
        url: httpUrl,
        isPublic: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = (context as { supabase: unknown }).supabase as any;
    await assertClubAdmin(supabase, data.clubId, userId);
    const { error } = await supabase.from("club_social_links").upsert(
      {
        club_id: data.clubId,
        platform: data.platform,
        url: data.url,
        is_public: data.isPublic,
      },
      { onConflict: "club_id,platform" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteClubSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), linkId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = (context as { supabase: unknown }).supabase as any;
    await assertClubAdmin(supabase, data.clubId, userId);
    const { error, count } = await supabase
      .from("club_social_links")
      .delete({ count: "exact" })
      .eq("club_id", data.clubId)
      .eq("id", data.linkId);
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error("Link not found.");
    return { ok: true };
  });

export const listClubSponsorBoard = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ clubId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    // Sponsor boards are marketing content — public like the club row.
    const admin = supabaseAdmin as any;
    const { data: rows, error } = await admin
      .from("club_sponsors_board")
      .select("id, name, tier, logo_url, link_url, display_order")
      .eq("club_id", data.clubId)
      .order("display_order", { ascending: true });
    // Same window as the social links above: no table yet → no sponsors, which
    // is the truth until migration 20260824160500 lands.
    if (error) {
      if (isMissingRelation(error)) return { sponsors: [] as ClubSponsorBoardEntry[] };
      throw new Error(error.message);
    }
    return {
      sponsors: (rows ?? []) as ClubSponsorBoardEntry[],
    };
  });

export const upsertClubSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clubId: z.string().uuid(),
        id: z.string().uuid().optional(), // present = update existing
        name: z.string().trim().min(1).max(120),
        tier: z
          .enum(["title", "presenting", "official", "partner", "community"])
          .default("partner"),
        logoUrl: httpUrl.optional().nullable(),
        linkUrl: httpUrl.optional().nullable(),
        displayOrder: z.number().int().min(0).max(999).default(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = (context as { supabase: unknown }).supabase as any;
    await assertClubAdmin(supabase, data.clubId, userId);
    const row = {
      club_id: data.clubId,
      name: data.name,
      tier: data.tier,
      logo_url: data.logoUrl ?? null,
      link_url: data.linkUrl ?? null,
      display_order: data.displayOrder,
    };
    if (data.id) {
      const { error } = await supabase
        .from("club_sponsors_board")
        .update(row)
        .eq("club_id", data.clubId)
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }
    const { data: inserted, error } = await supabase
      .from("club_sponsors_board")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted!.id as string };
  });

export const deleteClubSponsor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ clubId: z.string().uuid(), sponsorId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = (context as { supabase: unknown }).supabase as any;
    await assertClubAdmin(supabase, data.clubId, userId);
    const { error, count } = await supabase
      .from("club_sponsors_board")
      .delete({ count: "exact" })
      .eq("club_id", data.clubId)
      .eq("id", data.sponsorId);
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error("Sponsor not found.");
    return { ok: true };
  });

