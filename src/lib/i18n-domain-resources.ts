import type { Locale } from "@/lib/i18n";
import { arenaStandaloneCopy } from "@/lib/i18n/domains/arena-standalone";
import { sessionsArenaCopy } from "@/lib/i18n/domains/sessions-arena";
import { sessionsAttendanceCopy } from "@/lib/i18n/domains/sessions-attendance";
import { onboardingDataCopy } from "@/lib/i18n/domains/onboarding-data";
import { onboardingChromeCopy } from "@/lib/i18n/domains/onboarding-chrome";
import { membershipSuccessCopy } from "@/lib/i18n/domains/membership-success";
import { settingsSupportCopy } from "@/lib/i18n/domains/settings-support";
import { ordersCopy } from "@/lib/i18n/domains/orders";
import { clubWizardCopy } from "@/lib/i18n/domains/club-wizard";
import { teamWizardCopy } from "@/lib/i18n/domains/team-wizard";
import { guestManualPaymentCopy } from "@/lib/i18n/domains/guest-manual-payment";
import { cinematicPaymentCopy } from "@/lib/i18n/domains/cinematic-payment";
import { askLandingCopy } from "@/lib/i18n/domains/ask-landing";
import { askCopy } from "@/lib/i18n/domains/ask";
import { checkoutCopy } from "@/lib/i18n/domains/checkout";
import { checkoutErrorsCopy } from "@/lib/i18n/domains/checkout-errors";
import { clubsCopy } from "@/lib/i18n/domains/clubs";
import { commerceCopy } from "@/lib/i18n/domains/commerce";
import { deenReaderCopy } from "@/lib/i18n/domains/deen-reader";
import { leagueAdminArchiveCopy } from "@/lib/i18n/domains/league-admin-archive";
import { leagueAdminFlowCopy } from "@/lib/i18n/domains/league-admin-flow";
import { leagueAdminIssuesCopy } from "@/lib/i18n/domains/league-admin-issues";
import { leagueAdminLifecycleCopy } from "@/lib/i18n/domains/league-admin-lifecycle";
import { leagueAdminSeasonCopy } from "@/lib/i18n/domains/league-admin-season";
import { leagueCaptainCopy } from "@/lib/i18n/domains/league-captain";
import { leagueStaffCopy } from "@/lib/i18n/domains/league-staff";
import { leagueTeamCopy } from "@/lib/i18n/domains/league-team";
import { leaguesCopy } from "@/lib/i18n/domains/leagues";
import { marketingCopy } from "@/lib/i18n/domains/marketing";
import { membershipCopy } from "@/lib/i18n/domains/membership";
import { membershipPageCopy } from "@/lib/i18n/domains/membership-page";
import { paymentsCopy } from "@/lib/i18n/domains/payments";
import { sessionsLineupCopy } from "@/lib/i18n/domains/sessions-lineup";
import { sessionManageSheetCopy } from "@/lib/i18n/domains/session-manage-sheet";
import { sessionsLineupHostCopy } from "@/lib/i18n/domains/sessions-lineup-host";
import { sessionsHostCopy } from "@/lib/i18n/domains/sessions-host";
import { sessionsPageCopy } from "@/lib/i18n/domains/sessions-page";
import { sessionsReviewCopy } from "@/lib/i18n/domains/sessions-review";
import { sessionsReviewGuestCopy } from "@/lib/i18n/domains/sessions-review-guest";
import { sessionsReviewNudgeCopy } from "@/lib/i18n/domains/sessions-review-nudge";
import { sessionCoHostsCopy } from "@/lib/i18n/domains/session-cohosts";
import { sessionsRecapCardCopy } from "@/lib/i18n/domains/sessions-recap-card";
import { settingsAndShellCopy } from "@/lib/i18n/domains/settings-and-shell";
import { shellCopy } from "@/lib/i18n/domains/shell";
import { storeCopy } from "@/lib/i18n/domains/store";
import { storePdpJourneyCopy } from "@/lib/i18n/domains/store-pdp-journey";
import { footerCopy } from "@/lib/i18n/domains/footer";
import { verificationJourneyCopy } from "@/lib/i18n/domains/verification-journey";
import { sessionCreateWizardCopy } from "@/lib/i18n/domains/session-create-wizard";
import { sessionsDetailCopy } from "@/lib/i18n/domains/sessions-detail";
import { sportsCopy } from "@/lib/i18n/domains/sports";
import { staticPagesCopy } from "@/lib/i18n/domains/static-pages";
import { surfacesCopy } from "@/lib/i18n/domains/surfaces";
import { receiptCopy } from "@/lib/i18n/domains/receipt";
import { settingsAccountCopy } from "@/lib/i18n/domains/settings-account";
import { lesCopy } from "@/lib/i18n/domains/les";
import { storeKitConfigCopy } from "@/lib/i18n/domains/store-kit-config";
import { tabsProfileCopy } from "@/lib/i18n/domains/tabs-profile";
import { tabsShellCopy } from "@/lib/i18n/domains/tabs-shell";

// Domain copy lives in src/lib/i18n/domains/*.ts. Each file owns a disjoint set of keys and exports one
// object with an `en` block and a block per translated locale. The English base is the union of the `en`
// blocks; each non-English dictionary is `{ ...en, ...overrides }`, so English is the base and translations
// override it. i18n-domain-files-structure.test.ts fails if one locale defines a key in two domain files.
const DOMAIN_FILES = [
  arenaStandaloneCopy,
  lesCopy,
  askCopy,
  checkoutCopy,
  checkoutErrorsCopy,
  clubsCopy,
  commerceCopy,
  deenReaderCopy,
  leagueAdminArchiveCopy,
  leagueAdminFlowCopy,
  leagueAdminIssuesCopy,
  leagueAdminLifecycleCopy,
  leagueAdminSeasonCopy,
  leagueCaptainCopy,
  leagueStaffCopy,
  leagueTeamCopy,
  leaguesCopy,
  marketingCopy,
  membershipCopy,
  membershipPageCopy,
  paymentsCopy,
  sessionsLineupCopy,
  sessionsLineupHostCopy,
  sessionsHostCopy,
  sessionManageSheetCopy,
  sessionsPageCopy,
  sessionsReviewCopy,
  sessionsReviewGuestCopy,
  sessionsReviewNudgeCopy,
  sessionCoHostsCopy,
  sessionsRecapCardCopy,
  settingsAndShellCopy,
  shellCopy,
  storeCopy,
  storePdpJourneyCopy,
  footerCopy,
  verificationJourneyCopy,
  sessionCreateWizardCopy,
  sessionsDetailCopy,
  sportsCopy,
  staticPagesCopy,
  surfacesCopy,
  receiptCopy,
  settingsAccountCopy,
  storeKitConfigCopy,
  tabsProfileCopy,
  sessionsArenaCopy,
  sessionsAttendanceCopy,
  onboardingDataCopy,
  onboardingChromeCopy,
  membershipSuccessCopy,
  settingsSupportCopy,
  ordersCopy,
  clubWizardCopy,
  teamWizardCopy,
  guestManualPaymentCopy,
  cinematicPaymentCopy,
  askLandingCopy,
  tabsShellCopy,
] as const;

const en = {
  ...arenaStandaloneCopy.en,
  ...lesCopy.en,
  ...sessionsArenaCopy.en,
  ...sessionsAttendanceCopy.en,
  ...onboardingDataCopy.en,
  ...onboardingChromeCopy.en,
  ...membershipSuccessCopy.en,
  ...settingsSupportCopy.en,
  ...ordersCopy.en,
  ...clubWizardCopy.en,
  ...teamWizardCopy.en,
  ...guestManualPaymentCopy.en,
  ...cinematicPaymentCopy.en,
  ...askLandingCopy.en,
  ...askCopy.en,
  ...checkoutCopy.en,
  ...checkoutErrorsCopy.en,
  ...clubsCopy.en,
  ...commerceCopy.en,
  ...deenReaderCopy.en,
  ...leagueAdminArchiveCopy.en,
  ...leagueAdminFlowCopy.en,
  ...leagueAdminIssuesCopy.en,
  ...leagueAdminLifecycleCopy.en,
  ...leagueAdminSeasonCopy.en,
  ...leagueCaptainCopy.en,
  ...leagueStaffCopy.en,
  ...leagueTeamCopy.en,
  ...leaguesCopy.en,
  ...marketingCopy.en,
  ...membershipCopy.en,
  ...membershipPageCopy.en,
  ...paymentsCopy.en,
  ...sessionsLineupCopy.en,
  ...sessionsLineupHostCopy.en,
  ...sessionsHostCopy.en,
  ...sessionManageSheetCopy.en,
  ...sessionsPageCopy.en,
  ...sessionsReviewCopy.en,
  ...sessionsReviewGuestCopy.en,
  ...sessionsReviewNudgeCopy.en,
  ...sessionCoHostsCopy.en,
  ...sessionsRecapCardCopy.en,
  ...settingsAndShellCopy.en,
  ...shellCopy.en,
  ...storeCopy.en,
  ...storePdpJourneyCopy.en,
  ...footerCopy.en,
  ...verificationJourneyCopy.en,
  ...sessionCreateWizardCopy.en,
  ...sessionsDetailCopy.en,
  ...sportsCopy.en,
  ...staticPagesCopy.en,
  ...surfacesCopy.en,
  ...receiptCopy.en,
  ...settingsAccountCopy.en,
  ...storeKitConfigCopy.en,
  ...tabsProfileCopy.en,
  ...tabsShellCopy.en,
} as const;

export type DomainTranslationKey = keyof typeof en;
type DomainDictionary = Record<DomainTranslationKey, string>;

function localeOverrides(locale: Exclude<Locale, "en">): Partial<DomainDictionary> {
  const out: Partial<DomainDictionary> = {};
  for (const domain of DOMAIN_FILES) {
    const block = (domain as Record<string, Partial<DomainDictionary> | undefined>)[locale];
    if (block) Object.assign(out, block);
  }
  return out;
}

export const DOMAIN_DICTIONARIES: Record<Locale, DomainDictionary> = {
  en: { ...en } as DomainDictionary,
  ms: { ...en, ...localeOverrides("ms") } as DomainDictionary,
  ar: { ...en, ...localeOverrides("ar") } as DomainDictionary,
  id: { ...en, ...localeOverrides("id") } as DomainDictionary,
  tr: { ...en, ...localeOverrides("tr") } as DomainDictionary,
  ur: { ...en, ...localeOverrides("ur") } as DomainDictionary,
  fr: { ...en, ...localeOverrides("fr") } as DomainDictionary,
  zh: { ...en, ...localeOverrides("zh") } as DomainDictionary,
};
