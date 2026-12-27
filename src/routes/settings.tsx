import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { buildInternalTarget } from "@/lib/redirect-allowlist";
import { signOutClient } from "@/lib/auth-signout";
import { ArrowLeft, LogOut, ShieldCheck, FileText, User, Trophy, Moon, Bell, Lock, LifeBuoy, ShieldAlert, Crown } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useMembershipSettingsTarget } from "@/components/membership/MembershipEntry";
import { MotionPreferenceSettings } from "@/components/settings/MotionPreferenceSettings";
import { ThemeSettings } from "@/components/settings/ThemeSettings";
import { HapticsSettings } from "@/components/settings/HapticsSettings";
import { LanguageSettings } from "@/components/settings/LanguageSettings";
import { RegionSettings } from "@/components/settings/RegionSettings";
import { ConsentManagementSettings } from "@/components/settings/ConsentManagementSettings";
import { SettingsGroup, SettingsRow } from "@/components/settings/SettingsPrimitives";
import { SettingsSearch } from "@/components/settings/SettingsSearch";
import { ResetAllSettings } from "@/components/settings/ResetAllSettings";
import { useI18n } from "@/lib/i18n";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/settings")({
  beforeLoad: ({ location }) =>
    requireAuthClient({
      from: buildInternalTarget(location.pathname, location.searchStr, location.hash),
    }),
  head: () => ({ meta: [{ title: "Settings — ILWIR" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user } = useAuth();
  const { t } = useI18n();
  const membershipEntry = useMembershipSettingsTarget();

  if (pathname !== "/settings" && pathname !== "/settings/") {
    return <Outlet />;
  }

  const signOut = async () => {
    await signOutClient();
    toast.success(t("settings.signOut"));
    // replace: Back must not bounce through a protected page into /login again
    navigate({ to: "/login", replace: true });
  };

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      {/* ambient glow */}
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
            {t("settings.eyebrow")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t("settings.title")}</h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        {/* Account card */}
        <section className="mt-5 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <header className="flex items-center gap-2">
            <DiamondIcon className="h-4 w-4 text-gold" />
            <h2 className="font-display text-sm font-bold text-pearl">
              {t("settings.section.account")}
            </h2>
          </header>
          <p className="mt-2 truncate text-[12px] text-mist">
            {t("settings.signedInAs")} <span className="text-pearl">{user?.email ?? "—"}</span>
          </p>
        </section>

        <SettingsSearch />

        {/* Premium ecosystem groups — each links to its own category page */}
        <SettingsGroup title={t("settings.section.account")} icon={User}>
          <SettingsRow icon={User} label={t("settings.section.account")} to="/settings/account" />
          <SettingsRow
            icon={Trophy}
            label={t("settings.section.sportsIdentity")}
            to="/settings/sports"
          />
          {membershipEntry.enabled && (
            <SettingsRow icon={Crown} label={t(membershipEntry.labelKey)} to={membershipEntry.to} />
          )}
        </SettingsGroup>

        <SettingsGroup title={t("settings.section.barakah")} icon={Moon}>
          <SettingsRow icon={Moon} label={t("settings.section.barakah")} to="/settings/barakah" />
          <SettingsRow
            icon={Bell}
            label={t("settings.section.notifications")}
            to="/settings/notifications"
          />
        </SettingsGroup>

        <SettingsGroup title={t("settings.section.privacy")} icon={ShieldAlert}>
          <SettingsRow
            icon={ShieldAlert}
            label={t("settings.section.privacy")}
            to="/settings/privacy"
          />
          <SettingsRow icon={Lock} label={t("settings.section.data")} to="/settings/data" />
        </SettingsGroup>

        {/* Inline preference cards (kept from existing premium DNA) */}
        <ThemeSettings />
        <LanguageSettings />
        <RegionSettings />
        <MotionPreferenceSettings />
        <HapticsSettings />

        {/* Consent vault — view & re-accept current legal versions */}
        <ConsentManagementSettings />

        {/* Support & legal */}
        <SettingsGroup title={t("settings.section.support")} icon={LifeBuoy}>
          <SettingsRow
            icon={LifeBuoy}
            label={t("settings.section.support")}
            to="/settings/support"
          />
          <SettingsRow icon={ShieldCheck} label={t("settings.row.privacyPolicy")} to="/privacy" />
          <SettingsRow icon={FileText} label={t("settings.row.terms")} to="/terms" />
        </SettingsGroup>

        <ResetAllSettings />

        {/* Sign out */}
        <button
          type="button"
          onClick={signOut}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-300 transition hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" />
          {t("settings.signOut")}
        </button>

        <p className="mt-4 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          {t("settings.tagline")}
        </p>
      </main>
    </div>
  );
}
