import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { useEffect, useState, useMemo } from "react";
import { track } from "@/lib/analytics";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Shield, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { reportClientError } from "@/lib/error-reporter";
import { createClub, checkClubNameUnique } from "@/lib/clubs.functions";
import { CompletionScene } from "@/components/ui/ilwir";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { BackButton } from "@/components/navigation/BackButton";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { hasPerk } from "@/lib/membership-perks";
import { useUserId } from "@/hooks/use-user-id";
import { WizardShell } from "@/lib/wizard/WizardShell";
import { useWizardDraft } from "@/lib/wizard/use-wizard-draft";
import {
  clubDraftSchema,
  extractCreateClubPayload,
  type ClubDraft,
} from "@/lib/club-wizard.schema";
import { createClubWizardSteps } from "@/components/clubs/club-wizard-steps";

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
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useServerFn(createClub);
  const checkUnique = useServerFn(checkClubNameUnique);

  const { step, data, update, next, back, resume, complete } = useWizardDraft<ClubDraft>(
    "club_creation",
    clubDraftSchema,
  );

  const [submitting, setSubmitting] = useState(false);
  const [completion, setCompletion] = useState<{ id: string; name: string } | null>(null);

  // Resume server-persisted draft on mount (FR-112)
  useEffect(() => {
    resume().catch((err: unknown) => {
      void reportClientError({
        source: "clubs.new.resumeDraft",
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      toast.error("Could not load your saved draft. Starting with a fresh form.");
    });
  }, [resume]);

  // Mirror the server-side tier guard. Show an upsell instead of the form
  // when the user has hit their club limit.
  const membership = useMembership();
  const tier = membership.tier ?? "free";
  const uid = useUserId();
  const { data: ownedCount } = useQuery({
    queryKey: ["my-owned-clubs-count", uid],
    enabled: !!uid,
    queryFn: async () => {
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

  const { data: sports = [] } = useQuery({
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

  const steps = useMemo(
    () =>
      createClubWizardSteps({
        sports,
      }),
    [sports],
  );

  if (membership.isError || !membership.isResolved || !membership.tier) {
    return (
      <div className="grid min-h-[50vh] place-items-center p-6 text-center">
        <p role="status" className="max-w-sm text-sm text-mist">
          {membership.isError ? t("membership.statusBeforeClub") : t("membership.statusChecking")}
        </p>
      </div>
    );
  }

  // T124 / FR-113: check duplicate club names before moving to the final step
  async function handleNext() {
    const currentStepIndex = step;
    // When leaving step 1 (Identity, index 1) or entering step 10 (Review, index 10)
    if (currentStepIndex === 1 && data.name?.trim()) {
      try {
        const res = await checkUnique({ data: { name: data.name.trim() } });
        if (res.taken) {
          toast.error("A club with this name already exists. Please choose a distinctive name.");
          return;
        }
      } catch {
        /* fail-open on uniqueness check network error */
      }
    }
    next();
  }

  // T126 / FR-116: Failed publish leaves draft in place; clear draft ONLY on success
  async function submit() {
    if (submitting) return;
    const payload = extractCreateClubPayload(data);
    if (!payload.name || payload.name.length < 2) {
      toast.error("Club name is required");
      return;
    }

    setSubmitting(true);
    try {
      // Final uniqueness check before insert
      const res = await checkUnique({ data: { name: payload.name } });
      if (res.taken) {
        toast.error("A club with this name already exists. Please choose a distinctive name.");
        setSubmitting(false);
        return;
      }

      const club: any = await create({
        data: payload,
      });

      // Clear draft on successful completion
      await complete();
      toast.success("Club created. Lead from the front.");
      setCompletion({ id: club.id, name: payload.name });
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

      <div className={atLimit ? "hidden" : "max-w-xl mx-auto p-5"}>
        <WizardShell
          steps={steps}
          step={step}
          data={data}
          update={update}
          onNext={handleNext}
          onBack={back}
          onSubmit={submit}
          submitting={submitting}
          labels={{
            back: t("wizard.back"),
            next: t("wizard.continue"),
            submit: submitting ? t("wizard.foundingClub") : t("wizard.foundClub"),
            stepOf: t("wizard.stepOf"),
          }}
        />
      </div>
    </div>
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
    <div className="space-y-5 p-5 max-w-xl mx-auto">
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
