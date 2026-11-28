import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { fetchAllRows } from "@/lib/admin-exact-reads.server";

// 021 T026 — the one admin check. Admin authority is admin + super_admin; the private
// copy that asked only for "admin" refused a super_admin (the duplicate is removed).
async function assertAdmin(supabase: any, userId: string) {
  for (const role of ADMIN_AUTHORITY_ROLES) {
    const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (error) throw new Error("Role check failed.");
    if (data) return;
  }
  throw new Error("Forbidden");
}

export const getAdminUserEngagement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const now = Date.now();
    const sinceISO = (ms: number) => new Date(now - ms).toISOString();
    const D30 = sinceISO(30 * 86400_000);

    // 021 T029 / FR-015: every input was a capped sample (profiles 2000, the rest at the
    // PostgREST row ceiling), so tiers, distribution and the cohort counts were all wrong past
    // the cap. Read every row; use each table's actual unique key as the
    // tiebreaker (`user_id` for prefs/presence, which have no `id` column).
    const raw = await Promise.all([
      fetchAllRows<any>(() =>
        supabaseAdmin
          .from("profiles")
          .select("id, display_name, username, avatar_url, city, created_at, onboarded")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("user_sport_prefs").select("user_id").order("user_id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin
          .from("session_participants")
          .select("user_id, session_id, status, joined_at, attended_at")
          .order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin
          .from("session_views")
          .select("user_id, viewed_at")
          .gte("viewed_at", D30)
          .order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("tournament_teams").select("captain_id, created_at").order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("club_members").select("user_id, joined_at").order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("reviews").select("user_id, created_at").order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("user_presence").select("user_id, last_seen_at").order("user_id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("carts").select("user_id, updated_at").order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("orders").select("user_id, created_at, status").order("id", { ascending: true }),
      ),
      fetchAllRows<any>(() =>
        supabaseAdmin.from("sessions").select("id, start_at").order("id", { ascending: true }),
      ),
    ]);
    if (raw.some((r) => !r.complete)) {
      throw new Error("Engagement read exceeded the exact-read ceiling; refusing a partial score.");
    }
    const [
      profilesRes,
      prefsRes,
      partsRes,
      viewsRes,
      teamsRes,
      clubsRes,
      reviewsRes,
      presenceRes,
      cartsRes,
      ordersRes,
      sessionsRes,
    ] = raw.map((r) => ({ data: r.rows }));

    const profiles = (profilesRes.data ?? []) as any[];
    const sessionStart = new Map<string, string>(
      (sessionsRes.data ?? []).map((s: any) => [s.id, s.start_at]),
    );
    const onboardedSet = new Set<string>((prefsRes.data ?? []).map((p: any) => p.user_id));
    const sportPrefsSet = new Set<string>((prefsRes.data ?? []).map((p: any) => p.user_id));

    const score = new Map<string, number>();
    const attendedCount = new Map<string, number>();
    const noShowCount = new Map<string, number>();
    const lateCancelCount = new Map<string, number>();
    const playedSessions = new Map<string, Set<string>>();
    const browsedSet = new Set<string>();
    const lastActive = new Map<string, string>();

    const add = (uid: string | null | undefined, n: number) => {
      if (!uid) return;
      score.set(uid, (score.get(uid) ?? 0) + n);
    };

    for (const p of partsRes.data ?? []) {
      const uid = (p as any).user_id;
      const start = sessionStart.get((p as any).session_id);
      const past = !!start && new Date(start).getTime() < now;
      if ((p as any).status === "attended") {
        add(uid, 10);
        attendedCount.set(uid, (attendedCount.get(uid) ?? 0) + 1);
        if (!playedSessions.has(uid)) playedSessions.set(uid, new Set());
        playedSessions.get(uid)!.add((p as any).session_id);
      } else if ((p as any).status === "joined" && past && !(p as any).attended_at) {
        add(uid, -10);
        noShowCount.set(uid, (noShowCount.get(uid) ?? 0) + 1);
      } else if ((p as any).status === "left") {
        add(uid, -5);
        lateCancelCount.set(uid, (lateCancelCount.get(uid) ?? 0) + 1);
      }
    }
    for (const t of teamsRes.data ?? []) add((t as any).captain_id, 5);
    for (const c of clubsRes.data ?? []) add((c as any).user_id, 3);
    for (const r of reviewsRes.data ?? []) add((r as any).user_id, 2);

    const D7ms = now - 7 * 86400_000;
    const daysByUser = new Map<string, Set<string>>();
    for (const v of viewsRes.data ?? []) {
      const uid = (v as any).user_id;
      const at = (v as any).viewed_at as string;
      browsedSet.add(uid);
      const cur = lastActive.get(uid);
      if (!cur || cur < at) lastActive.set(uid, at);
      if (new Date(at).getTime() >= D7ms) {
        if (!daysByUser.has(uid)) daysByUser.set(uid, new Set());
        daysByUser.get(uid)!.add(at.slice(0, 10));
      }
    }
    for (const [uid, days] of daysByUser) add(uid, Math.min(7, days.size));

    for (const pr of presenceRes.data ?? []) {
      const uid = (pr as any).user_id;
      const at = (pr as any).last_seen_at as string;
      const cur = lastActive.get(uid);
      if (!cur || cur < at) lastActive.set(uid, at);
    }

    const orderedUsers = new Set<string>(
      (ordersRes.data ?? [])
        .filter((o: any) => o.status !== "pending" && o.status !== "cancelled")
        .map((o: any) => o.user_id),
    );
    const cartUsers = new Set<string>((cartsRes.data ?? []).map((c: any) => c.user_id));
    const bookedUsers = new Set<string>([...playedSessions.keys()]);

    const users = profiles.map((p: any) => {
      const raw = score.get(p.id) ?? 0;
      const s = Math.max(0, Math.min(100, raw));
      const attended = attendedCount.get(p.id) ?? 0;
      const sessionsCount = playedSessions.get(p.id)?.size ?? 0;
      const noShow = noShowCount.get(p.id) ?? 0;
      const lateCancel = lateCancelCount.get(p.id) ?? 0;
      const la = lastActive.get(p.id) ?? null;
      const isNew = now - new Date(p.created_at).getTime() < 14 * 86400_000;
      const dormant = !la || now - new Date(la).getTime() > 30 * 86400_000;
      let tier: "VIP" | "Active" | "Churning" | "New" | "Dormant" = "Active";
      if (s >= 80) tier = "VIP";
      else if (dormant) tier = "Dormant";
      else if (isNew) tier = "New";
      else if (noShow + lateCancel >= 2 || s < 20) tier = "Churning";

      const suggestions: string[] = [];
      if (tier === "Dormant") suggestions.push("Send re-engagement push");
      if (tier === "Churning") suggestions.push("Send incentive discount");
      if (tier === "New" && !onboardedSet.has(p.id)) suggestions.push("Send onboarding nudge");
      if (cartUsers.has(p.id) && !orderedUsers.has(p.id)) suggestions.push("Email cart reminder");
      if (browsedSet.has(p.id) && !bookedUsers.has(p.id))
        suggestions.push("Send first-session promo");

      // ─── Smart profile-completion nudges ─────────────────────────────
      // Empty profiles convert badly: no city = invisible to broadcasts,
      // no sports = generic alerts, no avatar = blank player card.
      if (!(p.city ?? "").trim())
        suggestions.push(
          "🏟 Which turf do you play on? Set your city to get instant match invites in 1 tap.",
        );
      if (!sportPrefsSet.has(p.id))
        suggestions.push(
          "⚽ Pick your sports (Futsal, Padel, Pickleball) for personalized game alerts.",
        );
      if (!(p.avatar_url ?? "").trim())
        suggestions.push(
          "📸 Complete your Player Card: Upload your athlete photo to show your AvatarTier ring.",
        );

      return {
        id: p.id,
        name: p.display_name || p.username || p.id.slice(0, 8),
        score: s,
        tier,
        attended,
        sessionsCount,
        noShow,
        lateCancel,
        lastActive: la,
        createdAt: p.created_at,
        suggestions,
      };
    });

    const tiers = { VIP: 0, Active: 0, Churning: 0, New: 0, Dormant: 0 } as Record<string, number>;
    for (const u of users) tiers[u.tier]++;

    const signups = profiles.length;
    const onboarded = profiles.filter((p: any) => onboardedSet.has(p.id) || p.onboarded).length;
    const firstSession = profiles.filter(
      (p: any) => (playedSessions.get(p.id)?.size ?? 0) >= 1,
    ).length;
    const repeat = profiles.filter((p: any) => (playedSessions.get(p.id)?.size ?? 0) >= 2).length;

    const brief = (list: any[]) =>
      list.slice(0, 12).map((p: any) => ({
        id: p.id,
        name: p.display_name || p.username || p.id.slice(0, 8),
      }));

    const browsedNeverBooked = profiles.filter(
      (p: any) => browsedSet.has(p.id) && !bookedUsers.has(p.id),
    );
    const noShowUsers = profiles.filter((p: any) => (noShowCount.get(p.id) ?? 0) > 0);
    const oneSessionOnly = profiles.filter((p: any) => (playedSessions.get(p.id)?.size ?? 0) === 1);
    const paymentAbandoned = profiles.filter(
      (p: any) => cartUsers.has(p.id) && !orderedUsers.has(p.id),
    );

    const distribution = Array.from({ length: 10 }, (_, i) => ({
      bucket: `${i * 10}-${i * 10 + 9}`,
      count: 0,
    }));
    for (const u of users) {
      const i = Math.min(9, Math.floor(u.score / 10));
      distribution[i].count++;
    }

    const topVips = users
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    const atRisk = users
      .filter((u) => u.tier === "Churning" || (u.tier === "Dormant" && u.attended > 0))
      .sort((a, b) => a.score - b.score)
      .slice(0, 15);

    // ─── DAU / WAU / MAU — real activity days from session_views + presence ───
    // A user is "active on day D" if they viewed a session or sent a heartbeat
    // that day. Buckets are computed from raw timestamps; nothing extrapolated.
    const day = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10) : null);
    const todayIso = new Date(now).toISOString().slice(0, 10);
    const wAgoIso = new Date(now - 7 * 86400_000).toISOString().slice(0, 10);
    const mAgoIso = new Date(now - 30 * 86400_000).toISOString().slice(0, 10);
    const activeDays = new Map<string, Set<string>>(); // uid → ISO days
    const markActive = (uid: string | null | undefined, iso: string | null | undefined) => {
      if (!uid || !iso) return;
      const d = day(iso)!;
      if (d > todayIso) return; // ignore clock-skewed future rows
      if (!activeDays.has(uid)) activeDays.set(uid, new Set());
      activeDays.get(uid)!.add(d);
    };
    for (const v of viewsRes.data ?? []) {
      const at = (v as any).viewed_at as string;
      if (!at || at < mAgoIso) continue;
      markActive((v as any).user_id, at);
    }
    for (const pr of presenceRes.data ?? []) {
      const at = (pr as any).last_seen_at as string;
      if (!at || at < mAgoIso) continue;
      markActive((pr as any).user_id, at);
    }
    const dauSet = new Set<string>();
    const wauSet = new Set<string>();
    const mauSet = new Set<string>();
    for (const [uid, days] of activeDays) {
      mauSet.add(uid);
      for (const d of days) {
        if (d >= wAgoIso) {
          wauSet.add(uid);
          if (d === todayIso) dauSet.add(uid);
        }
      }
    }
    // 30-day trend of daily active counts (real per-day uniques).
    const activityTrend: { day: string; active: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const dIso = new Date(now - i * 86400_000).toISOString().slice(0, 10);
      let n = 0;
      for (const [, days] of activeDays) if (days.has(dIso)) n++;
      activityTrend.push({ day: dIso.slice(5), active: n });
    }

    return {
      dau: dauSet.size,
      wau: wauSet.size,
      mau: mauSet.size,
      activityTrend,
      tiers,
      funnel: [
        { stage: "Signup", count: signups },
        { stage: "Onboarding", count: onboarded },
        { stage: "First Session", count: firstSession },
        { stage: "Repeat", count: repeat },
      ],
      painPoints: {
        browsedNeverBooked: { total: browsedNeverBooked.length, users: brief(browsedNeverBooked) },
        noShow: { total: noShowUsers.length, users: brief(noShowUsers) },
        oneSessionOnly: { total: oneSessionOnly.length, users: brief(oneSessionOnly) },
        paymentAbandoned: { total: paymentAbandoned.length, users: brief(paymentAbandoned) },
      },
      distribution,
      topVips,
      atRisk,
      users: users.slice(0, 200),
    };
  });

const ActionInput = z.object({
  userId: z.string().uuid(),
  channel: z.enum(["push", "email", "discount"]),
  title: z.string().min(1).max(120).optional(),
  body: z.string().max(500).optional(),
  discountPercent: z.number().int().min(1).max(90).optional(),
});

export const adminUserAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ActionInput.parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.channel === "discount") {
      const pct = data.discountPercent ?? 10;
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      const code = `VIP-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
      const { error } = await supabaseAdmin.from("discount_codes").insert({
        code,
        kind: "percent" as any,
        value: pct,
        max_uses: 1,
        status: "published" as any,
        notes: `Personal offer for ${data.userId}`,
        created_by: userId,
      });
      if (error) throw new Error(error.message);
      await supabaseAdmin.from("notifications").insert({
        user_id: data.userId,
        type: "discount",
        title: data.title ?? `Your ${pct}% off code`,
        body: data.body ?? `Use code ${code} at checkout.`,
        link: "/store",
      });
      return { ok: true, code };
    }

    const type = data.channel === "email" ? "email" : "push";
    const { error } = await supabaseAdmin.from("notifications").insert({
      user_id: data.userId,
      type,
      title: data.title ?? (type === "email" ? "We miss you" : "Come back to ILWIR"),
      body: data.body ?? "There are new sessions waiting for you.",
      link: "/",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
