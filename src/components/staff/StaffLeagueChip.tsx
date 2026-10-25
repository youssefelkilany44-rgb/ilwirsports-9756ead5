import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Archive, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { useI18n } from "@/lib/i18n";
import { staffManageLifecycle, staffSetSeasonEntryPrice } from "@/lib/admin-league-lifecycle.functions";
import { getStaffLeagueDetail } from "@/lib/staff-surfaces.functions";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type LifecycleAction =
  | "league.hide"
  | "league.show"
  | "league.archive"
  | "season.hide"
  | "season.show"
  | "season.archive"
  | "season.registration.open"
  | "season.registration.close"
  | "season.reopen";

function fmtMoney(cents: number, currency = "MYR") {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
}

function centsFromRm(value: string): number | null {
  const normalized = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function Inner({ leagueId, selectedSeasonId }: { leagueId: string; selectedSeasonId?: string | null }) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const { permissions } = useStaffLens();
  const fetchDetail = useServerFn(getStaffLeagueDetail);
  const manageLifecycle = useServerFn(staffManageLifecycle);
  const setEntryPrice = useServerFn(staffSetSeasonEntryPrice);
  const [priceOpen, setPriceOpen] = useState(false);
  const [priceRm, setPriceRm] = useState("");
  const [reopenReason, setReopenReason] = useState("");

  const { data } = useQuery({
    queryKey: ["staff-league-detail", leagueId],
    queryFn: () => fetchDetail({ data: { leagueId } }),
    staleTime: 30_000,
    retry: false,
  });

  const seasons: any[] = (data as any)?.seasons ?? [];
  const active = seasons.find((season) => season.id === selectedSeasonId) ?? seasons[0] ?? null;
  const canEdit = permissions.canEditLeague;
  const refresh = () => qc.invalidateQueries({ queryKey: ["staff-league-detail", leagueId] });

  const lifecycleMut = useMutation({
    mutationFn: (input: { action: LifecycleAction; targetId: string; reason?: string }) =>
      manageLifecycle({ data: input }),
    onSuccess: (result: any, input) => {
      if (result?.audit_failed) {
        toast.error(t("league.admin.lifecycle.auditFailed"), {
          description: typeof result.trace_id === "string" ? result.trace_id : undefined,
        });
        return;
      }
      toast.success(
        t(
          input.action.endsWith("archive")
            ? "league.admin.lifecycle.archived"
            : input.action === "season.reopen"
              ? "league.admin.lifecycle.reopened"
              : "league.admin.lifecycle.saved",
        ),
      );
      if (input.action === "season.reopen") setReopenReason("");
      refresh();
    },
    onError: () => toast.error(t("league.admin.lifecycle.actionFailed")),
  });

  const priceMut = useMutation({
    mutationFn: (entryFeeCents: number) =>
      setEntryPrice({
        data: {
          seasonId: active.id,
          entryFeeCents,
          expectedEntryFeeCents: Number(active.entry_fee_cents ?? 0),
        },
      }),
    onSuccess: (result: any) => {
      if (result?.audit_failed) {
        toast.error(t("league.admin.lifecycle.auditFailed"), {
          description: typeof result.trace_id === "string" ? result.trace_id : undefined,
        });
        return;
      }
      toast.success(t("league.admin.lifecycle.priceSaved"));
      setPriceOpen(false);
      refresh();
    },
    onError: (error: any) => {
      toast.error(
        String(error?.message ?? "").includes("RECORD_CHANGED")
          ? t("league.admin.lifecycle.priceChanged")
          : t("league.admin.lifecycle.saveFailed"),
      );
    },
  });

  if (!data) return null;

  const archive = (target: "league" | "season", targetId: string) => {
    if (window.confirm(t("league.admin.lifecycle.archiveConfirm"))) {
      lifecycleMut.mutate({ action: `${target}.archive` as LifecycleAction, targetId });
    }
  };

  return (
    <StaffChip
      label={t("league.staff.chip")}
      viewInAdminHref={`/admin/leagues/${leagueId}`}
      auditTarget={{ table: "leagues", id: leagueId }}
      meta={
        <>
          <StaffChipMetaRow k="Total entries" v={String(data.entries ?? 0)} />
          <StaffChipMetaRow k="Revenue (paid)" v={fmtMoney(data.revenueCents ?? 0)} />
          {active && <StaffChipMetaRow k={active.name ?? "Season"} v={fmtMoney(active.entry_fee_cents ?? 0)} />}
        </>
      }
      actions={
        canEdit && (
          <>
            {data.league && data.league.status !== "archived" && (
              <button
                type="button"
                disabled={lifecycleMut.isPending}
                onClick={() =>
                  lifecycleMut.mutate({
                    action: data.league.is_hidden ? "league.show" : "league.hide",
                    targetId: leagueId,
                  })
                }
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50"
              >
                {data.league.is_hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                {data.league.is_hidden ? t("league.admin.lifecycle.show") : t("league.admin.lifecycle.hide")}
              </button>
            )}
            {data.league && data.league.status !== "archived" && (
              <button
                type="button"
                disabled={lifecycleMut.isPending}
                onClick={() => archive("league", leagueId)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 disabled:opacity-50"
              >
                <Archive className="size-4" /> {t("league.admin.lifecycle.archive")}
              </button>
            )}
            {active && active.status !== "archived" && (
              <>
                <button
                  type="button"
                  disabled={lifecycleMut.isPending}
                  onClick={() =>
                    lifecycleMut.mutate({
                      action: active.is_hidden ? "season.show" : "season.hide",
                      targetId: active.id,
                    })
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-xs disabled:opacity-50"
                >
                  {active.is_hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                  {active.is_hidden ? t("league.admin.lifecycle.show") : t("league.admin.lifecycle.hide")}
                </button>
                <button
                  type="button"
                  disabled={lifecycleMut.isPending || (!active.registration_open && !["open", "active"].includes(active.status))}
                  onClick={() =>
                    lifecycleMut.mutate({
                      action: active.registration_open ? "season.registration.close" : "season.registration.open",
                      targetId: active.id,
                    })
                  }
                  className="inline-flex min-h-[44px] items-center rounded-md border border-emerald-400/30 px-3 text-xs disabled:opacity-50"
                >
                  {active.registration_open
                    ? t("league.admin.lifecycle.closeRegistration")
                    : t("league.admin.lifecycle.openRegistration")}
                </button>
                <button
                  type="button"
                  disabled={lifecycleMut.isPending}
                  onClick={() => archive("season", active.id)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-amber-400/40 px-3 text-xs text-amber-100 disabled:opacity-50"
                >
                  <Archive className="size-4" /> {t("league.admin.lifecycle.archive")}
                </button>
                {active.status === "completed" && (
                  <div className="flex min-w-[240px] flex-1 gap-2">
                    <input
                      value={reopenReason}
                      onChange={(event) => setReopenReason(event.target.value)}
                      minLength={8}
                      maxLength={500}
                      className="min-h-[44px] min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-xs"
                      placeholder={t("league.admin.lifecycle.reopenReason")}
                      aria-label={t("league.admin.lifecycle.reopenReason")}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        lifecycleMut.mutate({
                          action: "season.reopen",
                          targetId: active.id,
                          reason: reopenReason.trim(),
                        })
                      }
                      disabled={lifecycleMut.isPending || reopenReason.trim().length < 8}
                      className="inline-flex min-h-[44px] items-center rounded-md border border-sky-400/40 px-3 text-xs disabled:opacity-50"
                    >
                      {t("league.admin.lifecycle.reopen")}
                    </button>
                  </div>
                )}
                {active.status === "completed" ? (
                  <p className="basis-full text-xs text-mist">{t("league.admin.lifecycle.priceLocked")}</p>
                ) : (
                  <Dialog open={priceOpen} onOpenChange={setPriceOpen}>
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setPriceRm((Number(active.entry_fee_cents ?? 0) / 100).toFixed(2))}
                        className="inline-flex min-h-[44px] items-center rounded-md border border-gold/40 bg-gold/10 px-3 text-xs font-medium text-gold"
                      >
                        {t("league.admin.lifecycle.savePrice")}
                      </button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{t("league.admin.lifecycle.entryFeeRm")}</DialogTitle>
                      </DialogHeader>
                      <input
                        value={priceRm}
                        onChange={(event) => setPriceRm(event.target.value)}
                        inputMode="decimal"
                        aria-label={t("league.admin.lifecycle.entryFeeRm")}
                        className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm"
                      />
                      <p className="text-xs text-muted-foreground">{t("league.admin.lifecycle.priceFutureOnly")}</p>
                      <DialogFooter>
                        <button
                          type="button"
                          disabled={priceMut.isPending}
                          onClick={() => {
                            const cents = centsFromRm(priceRm);
                            if (cents === null) {
                              toast.error(t("league.admin.lifecycle.priceInvalid"));
                              return;
                            }
                            if (window.confirm(t("league.admin.lifecycle.priceConfirm"))) priceMut.mutate(cents);
                          }}
                          className="inline-flex min-h-[44px] items-center rounded-md bg-gold/80 px-3 text-xs font-semibold text-onyx disabled:opacity-50"
                        >
                          {priceMut.isPending ? t("league.admin.lifecycle.saving") : t("league.admin.lifecycle.savePrice")}
                        </button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </>
            )}
          </>
        )
      }
    />
  );
}

export function StaffLeagueChip({
  leagueId,
  selectedSeasonId,
}: {
  leagueId: string;
  selectedSeasonId?: string | null;
}) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <Inner leagueId={leagueId} selectedSeasonId={selectedSeasonId} />
      </div>
    </StaffOnly>
  );
}
