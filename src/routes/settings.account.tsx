import * as React from "react";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ChevronRight,
  KeyRound,
  Link2,
  MonitorSmartphone,
  ShieldCheck,
  User,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n";
import { BackButton } from "@/components/navigation/BackButton";
import { signOutEverywhere } from "@/lib/sign-out";
import { LogOut } from "lucide-react";

export const Route = createFileRoute("/settings/account")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Account · Settings — ILWIR" }] }),
  component: AccountSettingsPage,
});

const BASE_PATH = "/settings/account";

interface AccountRow {
  icon: LucideIcon;
  label: string;
  subtitle: string;
  to: string;
}

function AccountSettingsPage() {
  const { t, dir } = useI18n();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Nested routes (change-password / sessions / connections) render via Outlet
  if (pathname !== BASE_PATH && pathname !== `${BASE_PATH}/`) {
    return <Outlet />;
  }

  const eyebrowTracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";

  const rows: AccountRow[] = [
    {
      icon: User,
      label: "Edit profile",
      subtitle: "Manage your profile and personal info.",
      to: "/settings/account/edit",
    },
    {
      icon: KeyRound,
      label: "Change password",
      subtitle: "Update password and security settings.",
      to: "/settings/account/change-password",
    },
    {
      icon: MonitorSmartphone,
      label: "Login sessions",
      subtitle: "Manage active devices and logins.",
      to: "/settings/account/sessions",
    },
    {
      icon: Link2,
      label: "Connected accounts",
      subtitle: "Link Google, Apple, Discord, GitHub.",
      to: "/settings/account/connections",
    },
  ];

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.32), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div>
          <p className={`text-[10px] font-semibold uppercase ${eyebrowTracking} text-emerald-glow`}>
            {t("settings.eyebrow.account")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.account")}
          </h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        <ProfileHeader />

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
          className="mt-5 overflow-hidden rounded-3xl border border-border bg-card/50 backdrop-blur-md"
          style={{
            boxShadow:
              "0 1px 0 0 oklch(1 0 0 / 0.04) inset, 0 30px 60px -40px oklch(0.42 0.12 160 / 0.4)",
          }}
        >
          <header className="flex items-center gap-2 px-5 pt-4 pb-2">
            <User className="h-3.5 w-3.5 text-gold" />
            <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              {t("settings.section.account")}
            </h2>
          </header>
          <ul className="divide-y divide-border/60">
            {rows.map((row, i) => (
              <AccountRowItem key={row.to} row={row} index={i} />
            ))}
          </ul>
        </motion.section>

        <SignOutCard />
      </main>
    </div>
  );
}

/* -------------------------------- Sign out -------------------------------- */

function SignOutCard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  return (
    <section className="mt-4 rounded-3xl border border-rose-400/25 bg-rose-400/5 p-4">
      <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-rose-300">
        Sign out
      </h2>
      <p className="mt-1 text-xs text-mist">
        Signs this device out and clears what it was showing. Your account and orders stay as they are.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await signOutEverywhere(queryClient);
          navigate({ to: "/" });
        }}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-rose-400/40 bg-rose-400/10 px-4 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </section>
  );
}

/* ----------------------------- Profile header ----------------------------- */

interface ProfileData {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  onboarded: boolean;
}

async function fetchProfile(): Promise<ProfileData | null> {
  const __uid = getClientUserId();
  if (!__uid) return null;
  const { currentSession } = await import("@/lib/current-user");
  const sessUser = (await currentSession())?.user ?? null;
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, onboarded")
    .eq("id", __uid)
    .maybeSingle();
  if (!data) {
    return {
      id: __uid,
      display_name: sessUser?.email?.split("@")[0] ?? null,
      username: null,
      avatar_url: null,
      onboarded: false,
    };
  }
  return data as ProfileData;
}

function ProfileHeader() {
  const { data, isLoading } = useQuery({
    queryKey: ["settings", "account", "profile-header"],
    queryFn: fetchProfile,
    staleTime: 60_000,
  });

  if (isLoading || !data) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mt-5 flex items-center gap-4 rounded-3xl border border-border bg-card/40 p-4 backdrop-blur-md"
      >
        <Skeleton className="h-16 w-16 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-40" />
        </div>
      </motion.div>
    );
  }

  const displayName = data.display_name ?? data.username ?? "Player";
  const handle = data.username ? `@${data.username}` : "@unclaimed";
  const ilwirId = `ILW-${data.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 240, damping: 26 }}
      className="relative mt-5 overflow-hidden rounded-3xl border border-border bg-card/50 p-4 backdrop-blur-md"
      style={{
        boxShadow:
          "0 1px 0 0 oklch(1 0 0 / 0.05) inset, 0 30px 60px -40px oklch(0.42 0.12 160 / 0.45)",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full opacity-60 blur-3xl"
        style={{
          background: "radial-gradient(circle, oklch(0.42 0.12 160 / 0.45), transparent 70%)",
        }}
      />
      <div className="relative flex items-center gap-4">
        <motion.div
          whileHover={{ scale: 1.04 }}
          transition={{ type: "spring", stiffness: 300, damping: 18 }}
        >
          <div className="relative">
            <div
              aria-hidden
              className="absolute -inset-1 rounded-full opacity-70 blur-md"
              style={{
                background:
                  "conic-gradient(from 90deg, oklch(0.78 0.18 160 / 0.7), oklch(0.42 0.12 160 / 0.2), oklch(0.78 0.18 160 / 0.7))",
              }}
            />
            <Avatar className="relative h-16 w-16 border-2 border-emerald-glow/40">
              {data.avatar_url && <AvatarImage src={data.avatar_url} alt={displayName} />}
              <AvatarFallback className="bg-card font-display text-base font-bold text-emerald-glow">
                {initials || "IL"}
              </AvatarFallback>
            </Avatar>
          </div>
        </motion.div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate font-display text-lg font-bold text-pearl">{displayName}</h2>
            {data.onboarded && (
              <motion.span
                initial={{ scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.15 }}
                className="grid h-4 w-4 place-items-center rounded-full bg-emerald-glow/15 text-emerald-glow"
                aria-label="Verified"
                title="Verified"
              >
                <ShieldCheck className="h-3 w-3" />
              </motion.span>
            )}
          </div>
          <p className="truncate text-xs text-mist">{handle}</p>
          <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
            {ilwirId}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

/* -------------------------------- Row item -------------------------------- */

function AccountRowItem({ row, index }: { row: AccountRow; index: number }) {
  const [hover, setHover] = React.useState(false);
  const Icon = row.icon;

  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3, delay: 0.08 + index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      className="relative"
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
    >
      {/* Animated left indicator */}
      <motion.span
        aria-hidden
        className="absolute left-0 top-1/2 z-10 h-8 w-[3px] -translate-y-1/2 rounded-r-full bg-emerald-glow rtl:left-auto rtl:right-0 rtl:rounded-l-full rtl:rounded-r-none"
        style={{ boxShadow: "0 0 14px oklch(0.78 0.18 160 / 0.8)" }}
        initial={false}
        animate={{ scaleY: hover ? 1 : 0, opacity: hover ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      />

      {/* Soft gradient glow on hover */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        initial={false}
        animate={{ opacity: hover ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        style={{
          background:
            "linear-gradient(90deg, oklch(0.42 0.12 160 / 0.18) 0%, oklch(0.42 0.12 160 / 0.04) 60%, transparent 100%)",
        }}
      />

      {/* `preload={false}` equivalent: use plain anchor (avoids router preload crash) */}
      <motion.a
        href={row.to}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 380, damping: 26 }}
        className="relative z-[1] flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span className="flex min-w-0 items-center gap-3">
          <motion.span
            className="grid h-9 w-9 place-items-center rounded-xl border border-border bg-card/60 text-emerald-glow"
            animate={{
              boxShadow: hover
                ? "0 0 0 1px oklch(0.78 0.18 160 / 0.45), 0 0 18px oklch(0.78 0.18 160 / 0.35)"
                : "0 0 0 1px transparent, 0 0 0 transparent",
              borderColor: hover ? "oklch(0.78 0.18 160 / 0.55)" : "var(--border)",
            }}
            transition={{ duration: 0.25 }}
          >
            <Icon className="h-4 w-4" />
          </motion.span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-pearl">{row.label}</span>
            <span className="block truncate text-[11px] leading-snug text-mist">
              {row.subtitle}
            </span>
          </span>
        </span>
        <motion.span
          className="text-mist"
          initial={false}
          animate={{ x: hover ? 4 : 0, color: hover ? "oklch(0.78 0.18 160)" : undefined }}
          transition={{ type: "spring", stiffness: 320, damping: 22 }}
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </motion.span>
      </motion.a>
    </motion.li>
  );
}
