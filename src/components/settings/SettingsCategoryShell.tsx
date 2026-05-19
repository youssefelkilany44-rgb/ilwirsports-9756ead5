import * as React from "react";
import { Link, Outlet, useRouterState, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { SettingsGroup, SettingsRow } from "@/components/settings/SettingsPrimitives";
import { useI18n } from "@/lib/i18n";

interface RowItem {
  icon: LucideIcon;
  labelKey: string;
  hint?: string;
  soon?: boolean;
  to?: LinkProps["to"];
  onClick?: () => void;
}

interface Props {
  /** Plain text eyebrow. Prefer `eyebrowKey` for i18n. */
  eyebrow?: string;
  /** i18n key for the eyebrow; takes priority over `eyebrow`. */
  eyebrowKey?: string;
  titleKey: string;
  groupTitleKey: string;
  groupIcon?: LucideIcon;
  basePath?: string;
  rows: RowItem[];
  extra?: React.ReactNode;
}

/**
 * Shared shell used by every Settings category page (Account, Sports, etc).
 * Keeps the back chevron, ambient glow, and group card consistent.
 */
export function SettingsCategoryShell({
  eyebrow,
  eyebrowKey,
  titleKey,
  groupTitleKey,
  groupIcon,
  basePath,
  rows,
  extra,
}: Props) {
  const { t, dir } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const eyebrowText = eyebrowKey ? t(eyebrowKey) : eyebrow ?? "";
  // Arabic does not use uppercase letter-spacing tracking convention; keep
  // tracking subtle so the eyebrow doesn't look broken when letters can't
  // separate.
  const eyebrowTracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";

  if (basePath && pathname !== basePath && pathname !== `${basePath}/`) {
    return <Outlet />;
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
        <Link
          to="/settings"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p
            className={`text-[10px] font-semibold uppercase ${eyebrowTracking} text-emerald-glow`}
          >
            {eyebrowText}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t(titleKey)}</h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        <SettingsGroup title={t(groupTitleKey)} icon={groupIcon}>
          {rows.map((r) => (
            <SettingsRow
              key={r.labelKey}
              icon={r.icon}
              label={t(r.labelKey)}
              hint={r.hint}
              badge={r.soon ? t("settings.soon") : undefined}
              to={!r.soon ? r.to : undefined}
              onClick={
                r.soon
                  ? () => toast(t("settings.soon"))
                  : r.onClick ?? (r.to ? undefined : () => toast(t("settings.soon")))
              }
            />
          ))}
        </SettingsGroup>
        {extra}
      </main>
    </div>
  );
}
