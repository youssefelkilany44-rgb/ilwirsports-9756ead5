import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { useIsAdmin } from "@/lib/use-is-admin";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { cn } from "@/lib/utils";
import { supportInboxSummary } from "@/lib/support-inbox-summary";
import { useI18n } from "@/lib/i18n";

/**
 * Global Support pinned rows for the Chats tab.
 * - Members see "Official ILWIR Support" → /settings/support/contact.
 * - Staff see only the Support inbox in Chats. Staff may still use the
 *   customer Contact Support page from Help when shopping personally.
 */
export function SupportPinnedRows() {
  const { t } = useI18n();
  const uid = useUserId();
  const isAdmin = useIsAdmin();
  const [unread, setUnread] = useState(0);
  const [unreadOwner, setUnreadOwner] = useState<string | null>(null);
  const [adminWaiting, setAdminWaiting] = useState<number | null>(null);
  const [adminOpen, setAdminOpen] = useState<number | null>(null);
  const [adminOwner, setAdminOwner] = useState<string | null>(null);

  // user's thread unread
  useEffect(() => {
    if (!uid || isAdmin !== false) return;
    let cancel = false;
    const load = async () => {
      const { data } = await supabase
        .from("support_threads")
        .select("user_unread_count")
        .eq("user_id", uid)
        .maybeSingle();
      if (!cancel) {
        setUnread((data?.user_unread_count as number) ?? 0);
        setUnreadOwner(uid);
      }
    };
    load();
    const onWake = () => { if (!document.hidden) void load(); };
    const ch = supabase
      .channel(`support-pinned-${uid}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}`,
      }, (payload) => {
        if ((payload.new as { type?: unknown } | undefined)?.type === "support_reply") onWake();
      });
    safeSubscribe(ch);
    const poll = window.setInterval(onWake, 20_000);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      cancel = true;
      window.clearInterval(poll);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
      safeRemoveChannel(ch);
    };
  }, [uid, isAdmin]);

  // admin: count threads with unread
  useEffect(() => {
    if (!isAdmin || !uid) return;
    let cancel = false;
    const load = async () => {
      const [waiting, open] = await Promise.all([
        supabase.from("support_threads")
          .select("id", { count: "exact", head: true })
          .neq("status", "resolved").gt("admin_unread_count", 0),
        supabase.from("support_threads")
          .select("id", { count: "exact", head: true })
          .neq("status", "resolved"),
      ]);
      if (!cancel) {
        // Never claim "no threads" when an admin read has failed.
        setAdminWaiting(waiting.error ? null : waiting.count ?? 0);
        setAdminOpen(open.error ? null : open.count ?? 0);
        setAdminOwner(uid);
      }
    };
    load();
    const onWake = () => { if (!document.hidden) void load(); };
    const ch = supabase
      .channel(`support-pinned-admin-${uid}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}`,
      }, (payload) => {
        if ((payload.new as { type?: unknown } | undefined)?.type === "support_message") onWake();
      });
    safeSubscribe(ch);
    const poll = window.setInterval(onWake, 20_000);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      cancel = true;
      window.clearInterval(poll);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
      safeRemoveChannel(ch);
    };
  }, [isAdmin, uid]);

  return (
    <div className="border-b border-white/5">
      {isAdmin === false && (
      <Link
        to="/settings/support/contact"
        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
      >
        <div className="relative grid h-12 w-12 place-items-center rounded-full border border-[#EFB23E]/40 bg-gradient-to-br from-[#EFB23E]/20 to-[#EFB23E]/5">
          <ShieldCheck className="h-5 w-5 text-[#EFB23E]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-[15px] font-semibold text-pearl">{t("support.title")}</h3>
            <VerifiedTick variant="gold" size="sm" />
            <span className="rounded-full bg-[#EFB23E]/15 px-2 py-0.5 text-[10px] font-semibold text-[#EFB23E]">
              {t("support.official")}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-mist">
            {t("support.tagline")}
          </p>
        </div>
        {unreadOwner === uid && unread > 0 && (
          <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-[#EFB23E] px-1.5 text-[10px] font-bold text-onyx">
            {unread}
          </span>
        )}
      </Link>
      )}

      {isAdmin === true && (
        <Link
          to="/chats/admin-support"
          className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
        >
          <div className="grid h-12 w-12 place-items-center rounded-full border border-emerald-glow/40 bg-emerald-glow/10">
            <ShieldCheck className="h-5 w-5 text-emerald-glow" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-[15px] font-semibold text-pearl">{t("support.inbox")}</h3>
              <span className="rounded-full bg-emerald-glow/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-glow">
                {t("support.admin")}
              </span>
            </div>
            <p
              className={cn(
                "mt-0.5 truncate text-[13px]",
                adminOwner === uid && (adminWaiting ?? 0) > 0 ? "text-emerald-glow" : "text-mist",
              )}
            >
              {supportInboxSummary(adminOwner === uid ? adminOpen : null, adminOwner === uid ? adminWaiting : null)}
            </p>
          </div>
          {adminOwner === uid && (adminWaiting ?? 0) > 0 && (
            <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-emerald-glow px-1.5 text-[10px] font-bold text-onyx">
              {adminWaiting}
            </span>
          )}
        </Link>
      )}
    </div>
  );
}
