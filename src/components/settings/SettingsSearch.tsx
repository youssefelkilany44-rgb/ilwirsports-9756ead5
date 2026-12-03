import { useMemo, useState } from "react";
import { Search, User, Trophy, Moon, Bell, ShieldAlert, Lock, LifeBuoy, ShieldCheck, FileText, KeyRound, Link2, Smartphone, Eye, EyeOff, AtSign, Users, CloudMoon, CalendarDays, Sun, Languages, Globe, Download, Trash2, type LucideIcon } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

type Entry = {
  label: string;
  hint: string;
  to: string;
  icon: LucideIcon;
  keywords: string;
};

const ENTRIES: Entry[] = [
  // Account
  {
    label: "Edit profile",
    hint: "Name, handle, avatar",
    to: "/settings/account",
    icon: User,
    keywords: "account profile name avatar handle",
  },
  {
    label: "Change password",
    hint: "Update sign-in credentials",
    to: "/settings/account/change-password",
    icon: KeyRound,
    keywords: "password security credentials",
  },
  {
    label: "Active sessions",
    hint: "Devices signed in to ILWIR",
    to: "/settings/account/sessions",
    icon: Smartphone,
    keywords: "sessions devices logout security",
  },
  {
    label: "Connected accounts",
    hint: "Google, Apple, identities",
    to: "/settings/account/connections",
    icon: Link2,
    keywords: "connections google oauth identities link",
  },
  {
    label: "Sports identity",
    hint: "Your sports, levels, vibe",
    to: "/settings/sports",
    icon: Trophy,
    keywords: "sports identity levels vibe",
  },

  // Barakah
  {
    label: "Barakah mode",
    hint: "Spiritual ambience & pacing",
    to: "/settings/barakah",
    icon: Moon,
    keywords: "barakah islamic spiritual ambience",
  },
  {
    label: "Islamic reminders",
    hint: "Prayer, dhikr, dua nudges",
    to: "/settings/barakah",
    icon: Bell,
    keywords: "prayer dhikr dua reminder islamic",
  },
  {
    label: "Quiet during prayer",
    hint: "Silence non-urgent alerts",
    to: "/settings/barakah",
    icon: Moon,
    keywords: "quiet prayer silence",
  },
  {
    label: "Ramadan auto-detect",
    hint: "Auto ambience in Ramadan",
    to: "/settings/barakah",
    icon: CloudMoon,
    keywords: "ramadan holy month auto",
  },
  {
    label: "Jumu'ah reminders",
    hint: "Friday cues",
    to: "/settings/barakah",
    icon: CalendarDays,
    keywords: "friday jumuah jumah",
  },
  {
    label: "Golden glow",
    hint: "Subtle gold halo",
    to: "/settings/barakah",
    icon: Sun,
    keywords: "glow gold halo ambience",
  },
  {
    label: "Motion preference",
    hint: "Reduce or boost animations",
    to: "/settings/barakah",
    icon: DiamondIcon,
    keywords: "motion animation reduce performance",
  },

  // Notifications
  {
    label: "Notification preferences",
    hint: "Per-category alerts",
    to: "/settings/notifications",
    icon: Bell,
    keywords: "notifications alerts push email",
  },
  {
    label: "Quiet hours",
    hint: "Hold alerts at night",
    to: "/settings/notifications",
    icon: Moon,
    keywords: "quiet hours night sleep dnd",
  },
  {
    label: "Test notification",
    hint: "Send yourself a sample",
    to: "/settings/notifications",
    icon: Bell,
    keywords: "test push sample notification",
  },
  {
    label: "Mentions",
    hint: "When someone @ you",
    to: "/settings/notifications",
    icon: AtSign,
    keywords: "mention at tag",
  },

  // Privacy
  {
    label: "Profile visibility",
    hint: "Who can see your profile",
    to: "/settings/privacy/visibility",
    icon: Eye,
    keywords: "visibility privacy profile public",
  },
  {
    label: "Online status",
    hint: "Show when you're active",
    to: "/settings/privacy/online",
    icon: EyeOff,
    keywords: "online status presence",
  },
  {
    label: "Who can invite you",
    hint: "Invite permissions",
    to: "/settings/privacy/invites",
    icon: Users,
    keywords: "invites permission requests",
  },
  {
    label: "Blocked users",
    hint: "Manage block list",
    to: "/settings/privacy/blocked",
    icon: ShieldAlert,
    keywords: "block blocked users hide",
  },

  // Data
  {
    label: "Export my data",
    hint: "Download a JSON archive",
    to: "/settings/data/export",
    icon: Download,
    keywords: "export data download gdpr archive",
  },
  {
    label: "Delete account",
    hint: "30-day grace period",
    to: "/settings/data/delete",
    icon: Trash2,
    keywords: "delete account remove gdpr danger",
  },

  // Locale
  {
    label: "Language",
    hint: "App language",
    to: "/settings",
    icon: Languages,
    keywords: "language locale english arabic rtl",
  },
  {
    label: "Region",
    hint: "Your country & timezone",
    to: "/settings",
    icon: Globe,
    keywords: "region country timezone locale",
  },

  // Support / legal
  {
    label: "Support",
    hint: "Get help from the team",
    to: "/settings/support",
    icon: LifeBuoy,
    keywords: "help support contact email",
  },
  {
    label: "Privacy policy",
    hint: "How we handle your data",
    to: "/privacy",
    icon: ShieldCheck,
    keywords: "privacy policy gdpr legal",
  },
  {
    label: "Terms of service",
    hint: "Our terms",
    to: "/terms",
    icon: FileText,
    keywords: "terms legal tos service",
  },
];

export function SettingsSearch() {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const trimmed = q.trim().toLowerCase();

  const results = useMemo(() => {
    if (!trimmed) return [];
    const tokens = trimmed.split(/\s+/);
    return ENTRIES.filter((e) => {
      const hay = `${e.label} ${e.hint} ${e.keywords}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    }).slice(0, 12);
  }, [trimmed]);

  return (
    <section className="mt-5">
      <label className="relative block">
        <span className="sr-only">{t("settings.search.label")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("settings.search.placeholder")}
          className="w-full rounded-full border border-border bg-card/60 py-3 ps-10 pe-4 text-sm text-pearl placeholder:text-mist backdrop-blur-xl focus:border-emerald-glow/60 focus:outline-none focus:ring-2 focus:ring-emerald-glow/20"
        />
      </label>

      {trimmed && (
        <div className="mt-3 overflow-hidden rounded-3xl border border-border bg-card/70 backdrop-blur-xl">
          {results.length === 0 ? (
            <div className="px-5 py-6 text-center">
              <p className="text-sm text-mist">{t("settings.search.empty")}</p>
              <p className="mt-1 text-[11px] text-mist">
                {t("settings.search.hint")}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {results.map((e) => {
                const Icon = e.icon;
                return (
                  <li key={`${e.to}-${e.label}`}>
                    <a
                      href={e.to}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-card"
                      onClick={() => setQ("")}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-emerald-glow" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-pearl">{e.label}</span>
                          <span className="block truncate text-[11px] text-mist">{e.hint}</span>
                        </span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
