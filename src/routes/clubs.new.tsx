import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Shield, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { createClub } from "@/lib/clubs.functions";
import { CompletionScene } from "@/components/ui/ilwir";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { BackButton } from "@/components/navigation/BackButton";
import { useMembership } from "@/hooks/use-membership";
import { hasPerk } from "@/lib/membership-perks";
import { useUserId } from "@/hooks/use-user-id";

export const Route = createFileRoute("/clubs/new")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Create Club — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="clubs">
      <NewClubPage />
    </FeatureGate>
  ),
});

function NewClubPage() {
  const navigate = useNavigate();
  const create = useServerFn(createClub);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");
  const [sportId, setSportId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completion, setCompletion] = useState<{ id: string; name: string } | null>(null);

  // Mirror the server-side tier guard. Show an upsell instead of the form
  // when the user has hit their club limit.
  const membership = useMembership();
  const tier = membership.tier ?? "free";
  const uid = useUserId();
  const { data: ownedCount } = useQuery({
    queryKey: ["my-owned-clubs-count", uid],
    enabled: !!uid,
    queryFn: async () => {
      // Mirrors createClub: directory hubs are not clubs you run, so they
      // must not spend your allowance.
      const { count } = await (supabase as any)
        .from("clubs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", uid!)
        .eq("listing_kind", "community");
      return count ?? 0;
    },
    staleTime: 30_000,
  });
  const limit = hasPerk(tier, "clubs.unlimited") ? Infinity : hasPerk(tier, "clubs.three") ? 3 : 1;
  const atLimit = typeof ownedCount === "number" && ownedCount >= limit;

  const { data: sports } = useQuery({
    queryKey: ["sports"],
    queryFn: async () => {
      const { data } = await supabase
        .from("sports")
        .select("id, name, slug")
        .in("name", ALLOWED_SPORTS as unknown as string[])
        .order("name");
      return data ?? [];
    },
  });

  function autoSlug(v: string) {
    return v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  async function submit() {
    if (submitting) return;
    if (name.trim().length < 2) return toast.error("Name too short");
    const finalSlug = slug || autoSlug(name);
    setSubmitting(true);
    try {
      const club: any = await create({
        data: {
          name: name.trim(),
          slug: finalSlug,
          sport_id: sportId,
          description: description.trim() || undefined,
          region: region.trim() || undefined,
        },
      });
      toast.success("Club created. Lead from the front.");
      setCompletion({ id: club.id, name: name.trim() });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not create club");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+7.5rem)]">
      <CompletionScene
        open={!!completion}
        tone="mixed"
        eyebrow="Club founded"
        title={completion ? `${completion.name} is born.` : ""}
        subtitle="Plant your flag. Recruit your players. Build the legacy."
        icon={Shield}
        autoCloseMs={1800}
        onDone={() =>
          completion && navigate({ to: "/clubs/$clubId", params: { clubId: completion.id } })
        }
      />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
        <BackButton fallbackTo="/clubs" />
        <p className="font-display text-base font-bold text-pearl">New Club</p>
      </header>

      {atLimit && <ClubLimitUpsell limit={limit} />}

      <div className={atLimit ? "hidden" : "space-y-5 p-5"}>
        <Field label="Club name">
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slug) setSlug(autoSlug(e.target.value));
            }}
            placeholder="Al-Madinah FC"
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
          />
        </Field>
        <Field label="Slug" hint="Used in club URL. Lowercase, dashes only.">
          <input
            value={slug}
            onChange={(e) => setSlug(autoSlug(e.target.value))}
            placeholder="al-madinah"
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
          />
        </Field>
        <Field label="Sport">
          <div className="flex flex-wrap gap-2">
            {(sports ?? []).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSportId((id) => (id === s.id ? null : s.id))}
                className={`rounded-full border px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] ${
                  sportId === s.id
                    ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                    : "border-border bg-card text-mist"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Region">
          <input
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder="Kuala Lumpur"
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
          />
        </Field>
        <Field label="Description">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            placeholder="What does your club stand for?"
            className="w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
          />
        </Field>
      </div>

      <div
        className={
          (atLimit ? "hidden " : "") +
          "fixed inset-x-0 z-30 border-t border-border/60 bg-background/85 p-4 backdrop-blur-xl"
        }
        style={{ bottom: "var(--action-bar-offset)", boxShadow: "var(--action-bar-shadow)" }}
      >
        <button
          onClick={submit}
          disabled={submitting}
          className="w-full rounded-full bg-gradient-emerald py-3.5 text-[12px] font-bold uppercase tracking-[0.24em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
        >
          {submitting ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Create club"}
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">{label}</span>
        {hint && <span className="text-[9px] text-mist/70">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

function ClubLimitUpsell({ limit }: { limit: number }) {
  useEffect(() => {
    track("upgrade_banner_impression", {
      surface: "clubs_new_limit",
      perk: limit === 1 ? "clubs.three" : "clubs.unlimited",
      current_limit: limit,
    });
  }, [limit]);
  const onTap = (target: "pro" | "elite") => {
    track("club_limit_upsell_click", {
      surface: "clubs_new_limit",
      current_limit: limit,
      target_tier: target,
    });
    track("upgrade_banner_click", {
      surface: "clubs_new_limit",
      perk: target === "pro" ? "clubs.three" : "clubs.unlimited",
      target_tier: target,
    });
  };
  return (
    <div className="space-y-5 p-5">
      <div className="rounded-3xl border border-gold/30 bg-card p-6 text-center shadow-gold-soft">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
          <Lock className="h-5 w-5 text-onyx" />
        </div>
        <p className="mt-4 font-display text-lg font-bold text-pearl">
          You've reached your club limit
        </p>
        <p className="mt-2 text-sm text-mist">
          {limit === 1
            ? "Free members can run 1 club. Upgrade to Pro for 3, Elite for unlimited — plus more features."
            : "Pro members can run 3 clubs. Upgrade to Elite for unlimited clubs and more features."}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {limit === 1 && (
            <Link
              to="/membership"
              hash="pro"
              onClick={() => onTap("pro")}
              className="rounded-full bg-gradient-gold px-5 py-2 text-[12px] font-bold uppercase tracking-[0.22em] text-onyx"
            >
              Upgrade to Pro
            </Link>
          )}
          <Link
            to="/membership"
            hash="elite"
            onClick={() => onTap("elite")}
            className="rounded-full bg-gradient-emerald px-5 py-2 text-[12px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
          >
            Upgrade to Elite
          </Link>
          <Link
            to="/clubs"
            className="rounded-full border border-border px-5 py-2 text-[12px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            Back to clubs
          </Link>
        </div>
      </div>
    </div>
  );
}
