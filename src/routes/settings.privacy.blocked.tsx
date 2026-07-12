import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { ArrowLeft, Ban, Loader2, UserMinus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { BackButton } from "@/components/navigation/BackButton";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { resolveMembershipTiers, type DisplayTier } from "@/lib/membership-tiers";

export const Route = createFileRoute("/settings/privacy/blocked")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Blocked users · Settings — ILWIR" }] }),
  component: BlockedPage,
});

type Block = {
  id: string;
  blocked_id: string;
  reason: string | null;
  created_at: string;
  profile?: {
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
  } | null;
};

function BlockedPage() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Block[] | null>(null);
  const [tiers, setTiers] = useState<Record<string, DisplayTier>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("user_blocks")
      .select("id, blocked_id, reason, created_at")
      .order("created_at", { ascending: false });
    const blocks = (data as any[]) ?? [];
    const ids = blocks.map((b) => b.blocked_id);
    let profiles: Record<string, any> = {};
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .in("id", ids);
      profiles = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p]));
    }
    setRows(blocks.map((b) => ({ ...b, profile: profiles[b.blocked_id] ?? null })));
    setTiers(await resolveMembershipTiers(ids));
  }

  useEffect(() => {
    load();
  }, []);

  async function unblock(id: string) {
    setBusy(id);
    const { error } = await supabase.from("user_blocks").delete().eq("id", id);
    setBusy(null);
    if (error) {
      toast.error("Couldn't unblock.");
      return;
    }
    toast.success("Unblocked.");
    setRows((r) => r?.filter((x) => x.id !== id) ?? null);
  }

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Privacy
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Blocked users</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 px-5">
        {rows === null ? (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card/50 px-5 py-10 text-center">
            <Ban className="mx-auto h-8 w-8 text-mist/60" />
            <p className="mt-3 font-display text-base text-pearl">No one is blocked</p>
            <p className="mt-1 text-[12px] text-mist">
              The list stays clean. Block a player from their profile to add them here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/50 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <PlayerAvatar
                    userId={r.blocked_id ?? null}
                    avatarUrl={r.profile?.avatar_url}
                    displayName={r.profile?.display_name ?? r.profile?.username ?? "Player"}
                    size={36}
                    tier={tiers[r.blocked_id] ?? null}
                    noOpen
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-pearl">
                      {r.profile?.display_name ?? r.profile?.username ?? "Player"}
                    </p>
                    <p className="truncate text-[11px] text-mist">
                      Blocked {new Date(r.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => unblock(r.id)}
                  disabled={busy === r.id}
                  className="flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-emerald-100 active:scale-[0.97] disabled:opacity-50"
                >
                  <UserMinus className="h-3 w-3" />
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
