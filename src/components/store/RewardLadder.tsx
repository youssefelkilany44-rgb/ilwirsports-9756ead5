// Storefront reward-unlock ladder — wires tiles to REAL products flagged
// with products.unlock_level. Locked tiles show the "Unlock at Lv N" pill;
// unlocked tiles deep-link to the real PDP. Empty state when there are no
// reward products yet (no fake tiles).
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Lock, AlertTriangle } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { LockTile } from "@/components/rewards/LockTile";
import { getRewardLadder } from "@/lib/store-rewards.functions";
import type { StorefrontSource } from "./types";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function RewardLadder({ source }: { source: StorefrontSource }) {
  const fn = useServerFn(getRewardLadder);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["storefront", source, "reward-ladder"],
    queryFn: () => fn(),
    staleTime: 60_000,
    retry: 1,
    enabled: source === "live",
  });

  if (source !== "live") return null;
  if (isLoading) {
    return (
      <section className="mx-5 mt-10" aria-busy="true" aria-label="Loading reward locker">
        <div className="mb-3 h-4 w-40 animate-pulse rounded bg-card/60" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[4/5] animate-pulse rounded-2xl border border-border bg-card/60"
            />
          ))}
        </div>
      </section>
    );
  }
  if (isError) {
    return (
      <section className="mx-5 mt-10">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-rose-400" />
          <p className="mt-2 font-display text-sm font-bold text-pearl">
            Couldn't load your reward locker
          </p>
          <p className="mt-1 text-xs text-mist">Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-3 rounded-full border border-gold/40 bg-card/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold disabled:opacity-50"
          >
            {isFetching ? "Retrying…" : "Retry"}
          </button>
        </div>
      </section>
    );
  }
  const tiles = data?.tiles ?? [];

  return (
    <section className="mx-5 mt-10">
      <div className="mb-3 flex items-end justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold/90">
            Reward Locker
          </p>
          <h3 className="mt-1 font-display text-lg font-bold text-pearl">Unlock as you level up</h3>
        </div>
        {data ? (
          <span className="rounded-full border border-gold/30 bg-card/60 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Lv {data.user_level}
          </span>
        ) : null}
      </div>

      {tiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center">
          <DiamondIcon className="mx-auto h-6 w-6 text-gold/70" />
          <p className="mt-2 font-display text-sm font-bold text-pearl">Reward drops coming soon</p>
          <p className="mt-1 text-xs text-mist">
            Level-gated pieces will appear here as they launch.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tiles.map((t) => {
            const inner = (
              <div
                className={`group relative block aspect-[4/5] overflow-hidden rounded-2xl border bg-card transition ${
                  t.unlocked ? "border-gold/50 hover:border-gold" : "border-border"
                }`}
              >
                {t.image_url ? (
                  <SmartImage
                    src={t.image_url}
                    alt={t.title}
                    width={320}
                    sizes="(max-width: 640px) 50vw, 320px"
                    surface="store-grid"
                    className={`h-full w-full object-cover transition duration-700 ${
                      t.unlocked ? "group-hover:scale-[1.05]" : "opacity-40 blur-[2px]"
                    }`}
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-onyx via-onyx/40 to-transparent" />
                {!t.unlocked && (
                  <div className="absolute inset-0 grid place-items-center">
                    <div className="rounded-full bg-black/60 p-3 ring-1 ring-white/10 backdrop-blur-sm">
                      <Lock className="h-5 w-5 text-gold" />
                    </div>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-3">
                  <p className="font-display text-sm font-bold text-pearl line-clamp-1">
                    {t.title}
                  </p>
                  {t.unlocked ? (
                    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-gold/20 px-2 py-0.5 font-mono text-[10px] font-bold text-gold ring-1 ring-gold/40">
                      UNLOCKED
                    </span>
                  ) : (
                    <LockTile level={t.unlock_level} className="w-fit" />
                  )}
                </div>
              </div>
            );
            return t.unlocked ? (
              <Link
                key={t.id}
                to="/product/$slug"
                params={{ slug: t.slug }}
                aria-label={`Open ${t.title}`}
              >
                {inner}
              </Link>
            ) : (
              <div key={t.id} aria-label={`${t.title} locked until level ${t.unlock_level}`}>
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
