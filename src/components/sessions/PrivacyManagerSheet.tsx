import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Globe2, Lock, Shield, Link2, Copy, Trash2, Loader2, X, Plus } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import {
  updateSessionPrivacy,
  createSessionInvite,
  listSessionInvites,
  revokeSessionInvite,
} from "@/lib/sessions.functions";
import { buildSessionInviteShareUrl } from "@/lib/routes";
import { PremiumButton } from "@/components/ui/ilwir";

const VIS_OPTIONS = [
  { v: "public", l: "sd.pm.vis.public", icon: Globe2, hint: "sd.pm.vis.publicHint" },
  { v: "club", l: "sd.pm.vis.club", icon: Shield, hint: "sd.pm.vis.clubHint" },
  { v: "private", l: "sd.pm.vis.private", icon: Lock, hint: "sd.pm.vis.privateHint" },
  {
    v: "unlisted",
    l: "sd.pm.vis.unlisted",
    icon: Link2,
    hint: "sd.pm.vis.unlistedHint",
  },
] as const;

type Visibility = (typeof VIS_OPTIONS)[number]["v"];

export function PrivacyManagerSheet({
  sessionId,
  visibility,
  open,
  onClose,
  onChanged,
}: {
  sessionId: string;
  visibility: Visibility;
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const updateFn = useServerFn(updateSessionPrivacy);
  const createInvite = useServerFn(createSessionInvite);
  const listInvites = useServerFn(listSessionInvites);
  const revokeInvite = useServerFn(revokeSessionInvite);

  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);

  const { data: invites = [], refetch } = useQuery({
    queryKey: ["session-invites", sessionId],
    queryFn: () => listInvites({ data: { session_id: sessionId } }),
    enabled: open,
  });

  // Premium invite URLs are built via the shared helper so they always live
  // on the canonical production origin as `/invite/<TOKEN>` — never as
  // `?invite=` query strings on the current host.

  if (!open) return null;

  async function setVis(v: Visibility) {
    if (v === visibility) return;
    setSaving(true);
    try {
      await updateFn({ data: { id: sessionId, visibility: v } });
      toast.success(t("sd.pm.toast.updated"));
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      onChanged?.();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function newLink() {
    setCreating(true);
    try {
      const inv: any = await createInvite({
        data: { session_id: sessionId, mode: "link", expires_in_days: 14 },
      });
      const url = buildSessionInviteShareUrl(inv.token);
      try {
        await navigator.clipboard.writeText(url);
        toast.success(t("sd.pm.toast.copied"));
      } catch {
        toast.success(t("sd.pm.toast.created"));
      }
      refetch();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setCreating(false);
    }
  }

  async function copyExisting(token: string) {
    const url = buildSessionInviteShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("sd.pm.toast.linkCopied"));
    } catch {
      toast.error(t("sd.pm.toast.copyFail"));
    }
  }

  async function revoke(id: string) {
    try {
      await revokeInvite({ data: { id } });
      toast.success(t("sd.pm.toast.revoked"));
      refetch();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-background/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl border-t border-border bg-card p-5 shadow-elegant max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-pearl">{t("sd.pm.title")}</h2>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
            aria-label={t("sd.pm.close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
          {t("sd.pm.visEyebrow")}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {VIS_OPTIONS.map((o) => {
            const Icon = o.icon;
            const active = visibility === o.v;
            return (
              <button
                key={o.v}
                disabled={saving}
                onClick={() => setVis(o.v)}
                className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-emerald-core/60 bg-emerald-core/10 text-pearl"
                    : "border-border bg-background/50 text-mist hover:border-emerald-core/40"
                }`}
              >
                <span className="flex items-center gap-1.5 text-[12px] font-bold">
                  <Icon className="h-3.5 w-3.5" /> {t(o.l)}
                </span>
                <span className="text-[10px] leading-snug text-mist">{t(o.hint)}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              {t("sd.pm.invitesEyebrow")}
            </p>
            <button
              onClick={newLink}
              disabled={creating}
              className="flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-[11px] font-semibold text-emerald-glow hover:border-emerald-core/70 disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Plus className="h-3 w-3" />
              )}
              {t("sd.pm.newLink")}
            </button>
          </div>
          <div className="space-y-2">
            {invites.length === 0 && (
              <p className="rounded-2xl border border-dashed border-border p-4 text-center text-[11px] text-mist">
                {t("sd.pm.empty")}
              </p>
            )}
            {(invites as any[]).map((inv: any) => {
              const isLink = !!inv.token;
              const expired = inv.expires_at && new Date(inv.expires_at) < new Date();
              const revoked = !!inv.revoked_at;
              return (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-background/40 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-pearl">
                      {isLink
                        ? t("sd.pm.linkLabel", { token: String(inv.token).slice(0, 8) })
                        : (inv.profiles?.display_name ?? t("sd.pm.invitedUser"))}
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
                      {revoked
                        ? t("sd.pm.revoked")
                        : expired
                          ? t("sd.pm.expired")
                          : inv.expires_at
                            ? t("sd.pm.usageExp", {
                                count: inv.used_count ?? 0,
                                date: new Date(inv.expires_at).toLocaleDateString(),
                              })
                            : t("sd.pm.usageNoExp", { count: inv.used_count ?? 0 })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {isLink && !revoked && !expired && (
                      <button
                        onClick={() => copyExisting(inv.token)}
                        className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-pearl"
                        aria-label={t("sd.pm.copyAria")}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!revoked && (
                      <button
                        onClick={() => revoke(inv.id)}
                        className="grid h-8 w-8 place-items-center rounded-full border border-rose-400/40 text-rose-300 hover:bg-rose-400/10"
                        aria-label={t("sd.pm.revokeAria")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-5 border-t border-border bg-card/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md">
          <PremiumButton
            variant="ghost"
            size="md"
            onClick={onClose}
            className="w-full uppercase tracking-[0.22em]"
          >
            {t("sd.pm.done")}
          </PremiumButton>
        </div>
      </div>
    </div>
  );
}
