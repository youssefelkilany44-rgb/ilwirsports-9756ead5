/**
 * User-facing notification history (deep-link aware).
 * Lists notifications delivered to the current user by the FCM dispatcher.
 * Tapping a row stamps `opened_at`, then routes via the stored `url`.
 */
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import {
  Bell,
  BellOff,
  Check,
  Inbox,
  ShieldCheck,
  MessageCircle,
  Trophy,
  Users,
  UserPlus,
  UserMinus,
  CreditCard,
  Crown,
} from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { PushSubscribeCard } from "@/components/notifications/PushSubscribeCard";
import { NotificationListSkeleton } from "@/components/notifications/NotificationListSkeleton";
import { FriendRequestsCard } from "@/components/social/FriendRequestsCard";
import { isClubNotification, matchesFilter, type FilterTab } from "@/lib/notifications-filter";
import { track } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/notifications")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Notifications — ILWIR Sports" }] }),
  component: NotificationsPage,
});

type Row = {
  id: string;
  source: "push" | "inapp";
  type: string | null;
  title: string;
  body: string;
  url: string | null;
  category: string | null;
  delivered_at: string;
  opened_at: string | null;
  clicked_at: string | null;
  campaign_id: string | null;
};

function isClub(row: Row): boolean {
  return isClubNotification(row.type);
}

function iconFor(row: Row) {
  if (row.type === "friend_request") return <UserPlus className="h-4 w-4 text-emerald-glow" />;
  if (row.type === "club_join_pending") return <UserPlus className="h-4 w-4 text-gold" />;
  if (row.type === "club_join_approved") return <Users className="h-4 w-4 text-emerald-glow" />;
  if (row.type === "club_join_rejected") return <UserMinus className="h-4 w-4 text-red-400" />;
  if (row.type === "club_renewal_due") return <CreditCard className="h-4 w-4 text-gold" />;
  if (row.type === "club_renewal_paid") return <CreditCard className="h-4 w-4 text-emerald-glow" />;
  if (row.type === "club_owner_transferred") return <Crown className="h-4 w-4 text-gold" />;
  if (isClub(row)) return <Users className="h-4 w-4 text-emerald-glow" />;
  if (row.type === "verification_earned") return <ShieldCheck className="h-4 w-4" />;
  if (row.type?.startsWith("support_")) return <MessageCircle className="h-4 w-4" />;
  if (row.type === "payment_message") return <MessageCircle className="h-4 w-4 text-gold" />;
  if (row.type === "achievement" || row.type === "mvp_awarded")
    return <Trophy className="h-4 w-4" />;
  return null;
}

function timeAgo(iso: string, t: (k: string, v?: Record<string, string | number>) => string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return t("nt.now");
  const m = Math.floor(s / 60);
  if (m < 60) return t("nt.m", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("nt.h", { n: h });
  const d = Math.floor(h / 24);
  if (d < 7) return t("nt.d", { n: d });
  return new Date(iso).toLocaleDateString();
}

function NotificationsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const meId = useUserId();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<FilterTab>("all");

  useEffect(() => {
    let cancel = false;
    (async () => {
      // Scope to the signed-in user. The notification_history SELECT policy
      // is `auth.uid()=user_id OR has_role(admin)`, so without this filter
      // a staff/admin account would load a GLOBAL feed and their own bell
      // count would never clear (UPDATE policy only allows own rows).
      if (!meId) {
        setRows([]);
        return;
      }
      const [pushRes, inappRes] = await Promise.all([
        supabase
          .from("notification_history")
          .select("id,title,body,url,category,delivered_at,opened_at,clicked_at,campaign_id")
          .eq("user_id", meId)
          .order("delivered_at", { ascending: false })
          .limit(100),
        supabase
          .from("notifications")
          .select("id,type,title,body,link,created_at,read_at")
          .eq("user_id", meId)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if (cancel) return;
      const pushRows: Row[] = ((pushRes.data ?? []) as any[]).map((r) => ({
        id: `push:${r.id}`,
        source: "push",
        type: r.category ?? null,
        title: r.title,
        body: r.body,
        url: r.url,
        category: r.category,
        delivered_at: r.delivered_at,
        opened_at: r.opened_at,
        clicked_at: r.clicked_at,
        campaign_id: r.campaign_id,
      }));
      const inappRows: Row[] = ((inappRes.data ?? []) as any[]).map((r) => ({
        id: `inapp:${r.id}`,
        source: "inapp",
        type: r.type,
        title: r.title,
        body: r.body ?? "",
        url: r.link ?? null,
        category: r.type,
        delivered_at: r.created_at,
        opened_at: r.read_at,
        clicked_at: r.read_at,
        campaign_id: null,
      }));
      const merged = [...pushRows, ...inappRows].sort(
        (a, b) => new Date(b.delivered_at).getTime() - new Date(a.delivered_at).getTime(),
      );
      setRows(merged);
      // Mark unread rows as opened in BOTH tables.
      await Promise.all([
        supabase
          .from("notification_history")
          .update({ opened_at: new Date().toISOString() } as never)
          .eq("user_id", meId)
          .is("opened_at", null),
        supabase
          .from("notifications")
          .update({ read_at: new Date().toISOString() } as never)
          .eq("user_id", meId)
          .is("read_at", null),
      ]);
    })();
    return () => {
      cancel = true;
    };
  }, [meId]);

  // Honour deep-links like /notifications#requests by scrolling the
  // FriendRequestsCard into view and focusing it for screen readers.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#requests") return;
    const timer = setTimeout(() => {
      const el = document.getElementById("requests");
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      const card = el.nextElementSibling as HTMLElement | null;
      card?.setAttribute("tabindex", "-1");
      card?.focus({ preventScroll: true });
      track("requests_deeplink_open", { source: "notification" });
    }, 120);
    return () => clearTimeout(timer);
  }, [rows]);

  async function openRow(row: Row) {
    const rawId = row.id.replace(/^(push|inapp):/, "");
    track("notification_open", {
      source: row.source,
      type: row.type,
      has_url: Boolean(row.url),
    });
    if (!row.clicked_at) {
      if (row.source === "push") {
        void supabase
          .from("notification_history")
          .update({ clicked_at: new Date().toISOString() } as never)
          .eq("id", rawId);
        if (row.campaign_id) {
          void fetch("/api/public/push-track", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              campaignId: row.campaign_id,
              notificationId: rawId,
              type: "clicked",
            }),
            keepalive: true,
          });
        }
      } else {
        void supabase
          .from("notifications")
          .update({ read_at: new Date().toISOString() } as never)
          .eq("id", rawId);
      }
    }
    if (row.url) {
      try {
        const u = new URL(row.url, window.location.origin);
        if (u.origin === window.location.origin) {
          navigate({
            to: u.pathname + u.search + u.hash,
            search: true,
            params: true,
          });
          return;
        }
        window.location.href = row.url;
      } catch {
        navigate({
          to: row.url,
          search: true,
          params: true,
        });
      }
    }
  }

  return (
    <div className="min-h-dvh bg-background pb-24">
      <header className="flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {t("nt.inbox")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t("nt.title")}</h1>
        </div>
      </header>

      <main className="px-5 mt-6 space-y-4">
        <div id="requests" />
        <FriendRequestsCard />
        <PushSubscribeCard />
        {rows && rows.length > 0 && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: "all", label: t("nt.f.all") },
                { id: "clubs", label: t("nt.f.clubs") },
                { id: "sessions", label: t("nt.f.sessions") },
                { id: "other", label: t("nt.f.other") },
              ] as { id: FilterTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  track("notifications_filter_change", { filter: tab.id });
                }}
                data-testid={`notif-filter-${tab.id}`}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] transition ${
                  filter === tab.id
                    ? "border-emerald-glow/60 bg-emerald-glow/10 text-emerald-glow"
                    : "border-border bg-card/40 text-mist hover:text-pearl"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
        {rows === null ? (
          <NotificationListSkeleton />
        ) : rows.length === 0 ? (
          <div className="mt-12 flex flex-col items-center text-center">
            <Inbox className="h-10 w-10 text-mist mb-3" />
            <p className="text-pearl font-semibold">{t("nt.empty")}</p>
            <p className="text-[12px] text-mist mt-1 max-w-xs">
              {t("nt.emptyPre")}{" "}
              <Link to="/settings/notifications" className="text-emerald-glow underline">
                {t("nt.emptyLink")}
              </Link>{" "}
              {t("nt.emptyPost")}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows
              .filter((r) => matchesFilter(r.type, filter))
              .map((row) => {
                const unread = !row.opened_at && !row.clicked_at;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => openRow(row)}
                      className={`w-full text-left rounded-2xl border p-4 transition ${
                        unread
                          ? "border-emerald-glow/40 bg-emerald-glow/5 hover:bg-emerald-glow/10"
                          : "border-border bg-card/40 hover:bg-card/60"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 grid h-8 w-8 place-items-center rounded-full ${
                            unread ? "bg-emerald-glow/20 text-emerald-glow" : "bg-card text-mist"
                          }`}
                        >
                          {iconFor(row) ??
                            (unread ? (
                              <Bell className="h-4 w-4" />
                            ) : (
                              <BellOff className="h-4 w-4" />
                            ))}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-pearl truncate">{row.title}</p>
                            {row.clicked_at && <Check className="h-3 w-3 text-mist" />}
                          </div>
                          <p className="text-[12px] text-mist mt-0.5 line-clamp-2">{row.body}</p>
                          <div className="mt-1.5 flex items-center gap-2 text-[10px] text-mist uppercase tracking-[0.18em]">
                            <span>{timeAgo(row.delivered_at, t)}</span>
                            {row.category && (
                              <>
                                <span>·</span>
                                <span>{row.category === "plan_reminder" || row.category === "prayer_companion" ? t(`hk.cat.${row.category}`) : row.category}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </main>
    </div>
  );
}
