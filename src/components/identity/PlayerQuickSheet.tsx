/**
 * PlayerQuickSheet — premium mobile-first quick profile sheet.
 *
 * Opens on avatar tap from anywhere. Shows identity, sport badges, mutual
 * context, and quick actions. Cached 5min via TanStack Query so reopening
 * is instant.
 */
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  MessageCircle,
  UserPlus,
  UserCheck,
  UserMinus,
  Send,
  ExternalLink,
  Users,
  Shield,
  Check,
  X,
  Loader2,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { getPlayerQuickProfile, type PlayerQuickProfile } from "@/lib/player-identity.functions";
import { requestFriend, respondFriend, unfriend, toggleFollow } from "@/lib/social.functions";
import { SmartImage } from "@/components/SmartImage";
import { EliteIdentityCard } from "@/components/identity/EliteIdentityCard";
import { getPublicReputation } from "@/lib/reputation-public.functions";
import { ProfileCardExport } from "@/components/identity/ProfileCardExport";
import { IdentityStatsStrip } from "@/components/identity/IdentityStatsStrip";
import { pickSportsTitle } from "@/components/identity/SportsTitle";
import { useMembership } from "@/hooks/use-membership";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type Props = {
  userId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const SKILL_TONE: Record<string, string> = {
  beginner: "border-mist/40 text-mist",
  intermediate: "border-emerald-core/50 text-emerald-glow",
  advanced: "border-gold/50 text-gold",
  pro: "border-gold/80 text-gold",
};

export function PlayerQuickSheet({ userId, open, onOpenChange }: Props) {
  const { t } = useI18n();
  const fetchProfile = useServerFn(getPlayerQuickProfile);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["player-quick", userId],
    enabled: !!userId && open,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: () => fetchProfile({ data: { userId: userId! } }),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={cn(
          "max-h-[88vh] overflow-y-auto rounded-t-3xl border-gold/15 bg-onyx/95 px-0 pb-[calc(env(safe-area-inset-bottom)+1rem)]",
        )}
      >
        <VisuallyHidden.Root>
          <SheetTitle>{data?.display_name ?? t("hk.pq.title")}</SheetTitle>
          <SheetDescription>{t("hk.pq.desc")}</SheetDescription>
        </VisuallyHidden.Root>
        {/* grab handle */}
        <div className="mx-auto mb-2 mt-1 h-1.5 w-12 rounded-full bg-white/15" aria-hidden />

        {isLoading && <SheetSkeleton />}
        {isError && (
          <div className="px-6 py-10 text-center text-sm text-mist">
            Couldn't load this player right now.
          </div>
        )}
        {data && <SheetBody profile={data} onClose={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetSkeleton() {
  return (
    <div className="space-y-4 px-5 py-4">
      <div className="flex items-center gap-4">
        <div className="h-20 w-20 animate-pulse rounded-2xl bg-white/5" />
        <div className="flex-1 space-y-2">
          <div className="h-5 w-2/3 animate-pulse rounded bg-white/5" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-white/5" />
        </div>
      </div>
      <div className="h-16 animate-pulse rounded-2xl bg-white/5" />
      <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
    </div>
  );
}

function SheetBody({ profile, onClose }: { profile: PlayerQuickProfile; onClose: () => void }) {
  const { t } = useI18n();
  // identity card composes its own header
  const memberYear = profile.member_since ? new Date(profile.member_since).getFullYear() : null;
  const handle = profile.username ?? profile.id.slice(0, 8);
  const topSport = profile.sports[0] ?? null;
  const membership = useMembership();
  const publicTier =
    profile.display_tier === "free" ||
    profile.display_tier === "plus" ||
    profile.display_tier === "pro" ||
    profile.display_tier === "elite"
      ? profile.display_tier
      : null;
  const tier = profile.mutual.is_self
    ? membership.isResolved
      ? membership.tier
      : null
    : publicTier;

  const fetchRep = useServerFn(getPublicReputation);
  const repQ = useQuery({
    queryKey: ["public-reputation", profile.id],
    queryFn: () => fetchRep({ data: { userId: profile.id } }),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const reputation = repQ.data
    ? repQ.data.public
      ? {
          public: true as const,
          stats: repQ.data.stats,
          ovr: repQ.data.ovr,
          tier: repQ.data.tier,
          isSelf: repQ.data.isSelf,
        }
      : { public: false as const }
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="px-4 pb-2"
    >
      <EliteIdentityCard
        variant="sheet"
        tier={tier}
        name={profile.display_name ?? "Player"}
        handle={handle}
        avatarUrl={profile.avatar_url}
        city={profile.city}
        memberYear={memberYear}
        lastSeenAt={profile.edge.last_seen_at}
        reputation={reputation}
        topSport={
          topSport
            ? {
                name: topSport.name,
                skill_level: topSport.skill_level,
                positions: topSport.positions,
              }
            : null
        }
        stats={{
          sessions_joined: profile.stats.sessions_joined,
          sessions_hosted: profile.stats.sessions_hosted,
          attendance_rate: repQ.data?.public ? (repQ.data as any).consistency : undefined,
          streak: repQ.data?.public ? (repQ.data as any).streak : undefined,
        }}
      />

      {/* Identity snapshot — Level / Tier / XP / Streak / Best rank. */}
      <IdentityStatsStrip
        identity={profile.identity}
        tier={tier}
        streak={repQ.data?.public ? (repQ.data as any).streak : undefined}
      />

      {/* Dynamic sports title chip */}
      <div className="mt-3 flex items-center justify-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gradient-to-r from-gold/10 to-emerald-core/10 px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
          {pickSportsTitle({
            sport: topSport?.name,
            hosted: profile.stats.sessions_hosted,
            joined: profile.stats.sessions_joined,
          })}
        </span>
      </div>

      {profile.bio && (
        <p className="mt-3 line-clamp-3 px-1 text-[13px] leading-relaxed text-pearl/85">
          {profile.bio}
        </p>
      )}

      {/* Sport badges */}
      {profile.sports.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {profile.sports.slice(0, 6).map((s) => (
            <span
              key={s.id}
              className={cn(
                "rounded-full border bg-background/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em]",
                SKILL_TONE[s.skill_level] ?? SKILL_TONE.beginner,
              )}
            >
              {s.name} · {s.skill_level}
            </span>
          ))}
        </div>
      )}

      {/* Stat strip */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatTile label={t("hk.pq.joined")} value={profile.stats.sessions_joined} />
        <StatTile label={t("hk.pq.hosted")} value={profile.stats.sessions_hosted} />
        <StatTile label={t("hk.pq.clubs")} value={profile.clubs.length} />
      </div>

      {/* Radar moved above — kept here intentionally blank to avoid a duplicate render. */}

      {/* Share card (self-only) */}
      {profile.mutual.is_self && handle && (
        <ProfileCardExport handle={handle} displayName={profile.display_name ?? handle} />
      )}

      {/* Mutual context */}
      {!profile.mutual.is_self &&
        (profile.mutual.sessions_together > 0 ||
          profile.mutual.shared_clubs.length > 0 ||
          profile.mutual.mutual_friends > 0) && (
          <div className="mt-4 rounded-2xl border border-emerald-core/25 bg-emerald-core/[0.06] px-3 py-2.5">
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              {t("hk.pq.shared")}
            </p>
            <div className="mt-1.5 space-y-1 text-[12px] text-pearl/90">
              {profile.mutual.mutual_friends > 0 && (
                <p className="flex items-center gap-1.5">
                  <UserCheck className="h-3 w-3 text-gold" />
                  {t(profile.mutual.mutual_friends === 1 ? "hk.pq.mutual1" : "hk.pq.mutualN", { n: profile.mutual.mutual_friends })}
                </p>
              )}
              {profile.mutual.sessions_together > 0 && (
                <p className="flex items-center gap-1.5">
                  <Users className="h-3 w-3 text-emerald-glow" />
                  {t("hk.pq.together", { n: profile.mutual.sessions_together })}
                </p>
              )}
              {profile.mutual.shared_clubs.length > 0 && (
                <p className="flex items-center gap-1.5">
                  <Shield className="h-3 w-3 text-gold" />
                  {profile.mutual.shared_clubs.length === 1
                    ? t("hk.pq.bothIn", { club: profile.mutual.shared_clubs[0].name })
                    : t("hk.pq.sharedClubs", { n: profile.mutual.shared_clubs.length })}
                </p>
              )}
            </div>
          </div>
        )}

      {/* Clubs */}
      {profile.clubs.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
            {t("hk.pq.clubs")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {profile.clubs.slice(0, 5).map((c) => (
              <Link
                key={c.id}
                to="/clubs/$clubId"
                params={{ clubId: c.id }}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-2.5 py-1 text-[11px] font-semibold text-pearl transition hover:border-gold/40"
              >
                {c.avatar_url ? (
                  <SmartImage
                    src={c.avatar_url}
                    alt=""
                    width={32}
                    height={32}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                ) : (
                  <Shield className="h-3 w-3 text-gold" />
                )}
                {c.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-5 grid grid-cols-1 gap-2">
        {!profile.mutual.is_self && (
          <Link
            to="/dm/$userId"
            params={{ userId: profile.id }}
            onClick={onClose}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-emerald-core to-emerald-glow px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-onyx transition active:scale-[0.98]"
          >
            <MessageCircle className="h-4 w-4" />
            {t("hk.pq.message")}
          </Link>
        )}
        <Link
          to="/u/$handle"
          params={{ handle }}
          onClick={onClose}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] transition active:scale-[0.98]",
            profile.mutual.is_self
              ? "bg-gradient-to-br from-emerald-core to-emerald-glow text-onyx"
              : "border border-gold/40 bg-gold/10 text-gold",
          )}
        >
          <ExternalLink className="h-4 w-4" />
          View Profile
        </Link>
        {profile.mutual.is_self && (
          <Link
            to="/settings/account/edit"
            onClick={onClose}
            className="flex items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-gold transition active:scale-[0.98]"
          >
            Edit Profile
          </Link>
        )}
      </div>

      {!profile.mutual.is_self && <SocialActions profile={profile} />}
    </motion.div>
  );
}

function SocialActions({ profile }: { profile: PlayerQuickProfile }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const reqFn = useServerFn(requestFriend);
  const respFn = useServerFn(respondFriend);
  const unfriendFn = useServerFn(unfriend);
  const followFn = useServerFn(toggleFollow);
  const queryKey = ["player-quick", profile.id];

  const patch = (next: Partial<PlayerQuickProfile["edge"]>) => {
    qc.setQueryData<PlayerQuickProfile>(queryKey, (prev) =>
      prev ? { ...prev, edge: { ...prev.edge, ...next } } : prev,
    );
  };

  const requestM = useMutation({
    mutationFn: () => reqFn({ data: { userId: profile.id } }),
    onSuccess: (res) => {
      patch({
        friend_status: res.status,
        friend_direction: res.status === "pending" ? "out" : "out",
      });
      toast.success(res.status === "accepted" ? t("hk.pq.tConnected") : t("hk.pq.tSent"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("hk.pq.eSend")),
  });

  const acceptM = useMutation({
    mutationFn: () => respFn({ data: { userId: profile.id, accept: true } }),
    onSuccess: () => {
      patch({ friend_status: "accepted", friend_direction: "in" });
      toast.success(t("hk.pq.tAccepted"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("hk.pq.eAccept")),
  });

  const declineM = useMutation({
    mutationFn: () => respFn({ data: { userId: profile.id, accept: false } }),
    onSuccess: () => {
      patch({ friend_status: null, friend_direction: null });
      toast.message(t("hk.pq.tDismissed"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("hk.pq.eDecline")),
  });

  const unfriendM = useMutation({
    mutationFn: () => unfriendFn({ data: { userId: profile.id } }),
    onSuccess: () => {
      patch({ friend_status: null, friend_direction: null });
      toast.message(t("hk.pq.tRemoved"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("hk.pq.eRemove")),
  });

  const followM = useMutation({
    mutationFn: (next: boolean) => followFn({ data: { userId: profile.id, follow: next } }),
    onMutate: (next) => {
      const prev = profile.edge.is_following;
      patch({ is_following: next });
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx) patch({ is_following: ctx.prev });
      toast.error(e?.message ?? t("hk.pq.eFollow"));
    },
  });

  const { friend_status, friend_direction, is_following } = profile.edge;
  const pending =
    requestM.isPending || acceptM.isPending || declineM.isPending || unfriendM.isPending;

  return (
    <div className="mt-2 space-y-2">
      {friend_status === "pending" && friend_direction === "in" ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => acceptM.mutate()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/15 px-4 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition active:scale-[0.98] disabled:opacity-60"
          >
            {acceptM.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {t("hk.pq.accept")}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => declineM.mutate()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/40 px-4 py-2.5 text-[11px] font-semibold text-mist transition active:scale-[0.98] disabled:opacity-60"
          >
            <X className="h-3.5 w-3.5" />
            {t("hk.pq.decline")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <FriendButton
            status={friend_status}
            direction={friend_direction}
            pending={pending}
            onRequest={() => requestM.mutate()}
            onUnfriend={() => unfriendM.mutate()}
          />
          <button
            type="button"
            disabled={followM.isPending}
            onClick={() => followM.mutate(!is_following)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-2xl border px-4 py-2.5 text-[11px] font-semibold transition active:scale-[0.98] disabled:opacity-60",
              is_following
                ? "border-gold/40 bg-gold/10 text-gold"
                : "border-border bg-card/40 text-pearl",
            )}
          >
            {is_following ? <Check className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
            {is_following ? t("hk.pq.following") : t("hk.pq.follow")}
          </button>
        </div>
      )}
    </div>
  );
}

function FriendButton({
  status,
  direction,
  pending,
  onRequest,
  onUnfriend,
}: {
  status: PlayerQuickProfile["edge"]["friend_status"];
  direction: PlayerQuickProfile["edge"]["friend_direction"];
  pending: boolean;
  onRequest: () => void;
  onUnfriend: () => void;
}) {
  const { t } = useI18n();
  if (status === "accepted") {
    return (
      <button
        type="button"
        disabled={pending}
        onClick={onUnfriend}
        className="group flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/15 px-4 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition active:scale-[0.98] disabled:opacity-60"
      >
        <UserCheck className="h-3.5 w-3.5 group-hover:hidden" />
        <UserMinus className="hidden h-3.5 w-3.5 group-hover:inline" />
        <span className="group-hover:hidden">{t("hk.pq.friends")}</span>
        <span className="hidden group-hover:inline">{t("hk.pq.unfriend")}</span>
      </button>
    );
  }
  if (status === "pending" && direction === "out") {
    return (
      <button
        type="button"
        disabled={pending}
        onClick={onUnfriend}
        className="flex items-center justify-center gap-1.5 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-[11px] font-semibold text-gold transition active:scale-[0.98] disabled:opacity-60"
      >
        <Loader2 className="h-3.5 w-3.5" />
        {t("hk.pq.requested")}
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onRequest}
      className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/10 px-4 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition active:scale-[0.98] disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <UserPlus className="h-3.5 w-3.5" />
      )}
      {t("hk.pq.addFriend")}
    </button>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-background/40 px-3 py-2 text-center">
      <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{label}</p>
      <p className="font-display text-lg font-black leading-tight text-pearl">{value}</p>
    </div>
  );
}
