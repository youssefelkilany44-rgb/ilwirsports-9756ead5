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
import { deenHubCopy } from "@/lib/i18n/domains/deen-hub";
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
// Owner-confirmed trust-page copy is kept here to limit this update to the requested files.
const trustPagesCopy = {
  en: {
    "contact.company.h": "Company details",
    "contact.company.operator": "ILWIR Sports is operated by KILANY (M) SDN BHD.",
    "contact.company.addressLabel": "Registered address",
    "contact.company.response": "We answer support email within two business days, usually sooner.",
    "about.operator.identity": "ILWIR Sports was founded by Yusuf Hatem. It is operated by KILANY (M) SDN BHD.",
    "about.operator.biography": "Yusuf Hatem is a BEM-registered Graduate Engineer in mechatronics based in Kuala Lumpur. He reviews what the site publishes.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  ms: {
    "contact.company.h": "Maklumat syarikat",
    "contact.company.operator": "ILWIR Sports dikendalikan oleh KILANY (M) SDN BHD.",
    "contact.company.addressLabel": "Alamat berdaftar",
    "contact.company.response": "Kami membalas e-mel sokongan dalam masa dua hari bekerja, biasanya lebih awal.",
    "about.operator.identity": "ILWIR Sports diasaskan oleh Yusuf Hatem. Ia dikendalikan oleh KILANY (M) SDN BHD.",
    "about.operator.biography": "Yusuf Hatem ialah Jurutera Siswazah berdaftar BEM dalam bidang mekatronik yang berpangkalan di Kuala Lumpur. Beliau menyemak apa yang diterbitkan oleh laman ini.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  ar: {
    "contact.company.h": "بيانات الشركة",
    "contact.company.operator": "تدير ILWIR Sports شركة KILANY (M) SDN BHD.",
    "contact.company.addressLabel": "العنوان المسجّل",
    "contact.company.response": "نردّ على رسائل الدعم خلال يومَي عمل، وعادةً قبل ذلك.",
    "about.operator.identity": "أسّس يوسف حاتم ILWIR Sports. وتديرها شركة KILANY (M) SDN BHD.",
    "about.operator.biography": "يوسف حاتم مهندس خريج مسجّل لدى BEM في الميكاترونكس ومقيم في كوالالمبور. وهو يراجع ما ينشره الموقع.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  id: {
    "contact.company.h": "Informasi perusahaan",
    "contact.company.operator": "ILWIR Sports dioperasikan oleh KILANY (M) SDN BHD.",
    "contact.company.addressLabel": "Alamat terdaftar",
    "contact.company.response": "Kami menjawab email dukungan dalam dua hari kerja, biasanya lebih cepat.",
    "about.operator.identity": "ILWIR Sports didirikan oleh Yusuf Hatem. Platform ini dioperasikan oleh KILANY (M) SDN BHD.",
    "about.operator.biography": "Yusuf Hatem adalah Insinyur Lulusan terdaftar BEM di bidang mekatronika yang berbasis di Kuala Lumpur. Ia meninjau apa yang diterbitkan situs ini.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  tr: {
    "contact.company.h": "Şirket bilgileri",
    "contact.company.operator": "ILWIR Sports, KILANY (M) SDN BHD tarafından işletilmektedir.",
    "contact.company.addressLabel": "Kayıtlı adres",
    "contact.company.response": "Destek e-postalarına iki iş günü içinde, genellikle daha erken yanıt veririz.",
    "about.operator.identity": "ILWIR Sports, Yusuf Hatem tarafından kuruldu. KILANY (M) SDN BHD tarafından işletilmektedir.",
    "about.operator.biography": "Yusuf Hatem, Kuala Lumpur'da yaşayan, BEM kayıtlı mekatronik Lisans Mühendisidir. Sitenin yayımladıklarını o inceler.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  ur: {
    "contact.company.h": "کمپنی کی تفصیلات",
    "contact.company.operator": "ILWIR Sports کو KILANY (M) SDN BHD چلاتی ہے۔",
    "contact.company.addressLabel": "رجسٹرڈ پتہ",
    "contact.company.response": "ہم سپورٹ ای میل کا جواب دو کاروباری دنوں کے اندر دیتے ہیں، عموماً اس سے پہلے۔",
    "about.operator.identity": "ILWIR Sports کی بنیاد یوسف حاتم نے رکھی۔ اسے KILANY (M) SDN BHD چلاتی ہے۔",
    "about.operator.biography": "یوسف حاتم کوالالمپور میں مقیم، BEM میں رجسٹرڈ میکاٹرونکس گریجویٹ انجینئر ہیں۔ سائٹ جو کچھ شائع کرتی ہے اس کا جائزہ وہی لیتے ہیں۔",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  fr: {
    "contact.company.h": "Informations sur la société",
    "contact.company.operator": "ILWIR Sports est exploité par KILANY (M) SDN BHD.",
    "contact.company.addressLabel": "Adresse du siège social",
    "contact.company.response": "Nous répondons aux e-mails d’assistance sous deux jours ouvrés, généralement plus tôt.",
    "about.operator.identity": "ILWIR Sports a été fondé par Yusuf Hatem. Il est exploité par KILANY (M) SDN BHD.",
    "about.operator.biography": "Yusuf Hatem est ingénieur diplômé en mécatronique inscrit au BEM et basé à Kuala Lumpur. Il relit ce que publie le site.",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
  zh: {
    "contact.company.h": "公司信息",
    "contact.company.operator": "ILWIR Sports 由 KILANY (M) SDN BHD 运营。",
    "contact.company.addressLabel": "注册地址",
    "contact.company.response": "我们会在两个工作日内回复支持邮件，通常会更快。",
    "about.operator.identity": "ILWIR Sports 由 Yusuf Hatem 创办，由 KILANY (M) SDN BHD 运营。",
    "about.operator.biography": "Yusuf Hatem 是常驻吉隆坡、在 BEM 注册的机电一体化毕业工程师，负责审核网站发布的内容。",
    "contact.company.address": "No. 15, Jalan Mamanda 7/1, Off Jalan Ampang, 68000 Ampang, Selangor, Malaysia",
  },
} as const;

const DOMAIN_FILES = [
  arenaStandaloneCopy,
  lesCopy,
  askCopy,
  checkoutCopy,
  checkoutErrorsCopy,
  clubsCopy,
  commerceCopy,
  deenReaderCopy,
  deenHubCopy,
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
  ...deenHubCopy.en,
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
  ...trustPagesCopy.en,
} as const;

export type DomainTranslationKey = keyof typeof en;
type DomainDictionary = Record<DomainTranslationKey, string>;

function localeOverrides(locale: Exclude<Locale, "en">): Partial<DomainDictionary> {
  const out: Partial<DomainDictionary> = {};
  for (const domain of DOMAIN_FILES) {
    const block = (domain as Record<string, Partial<DomainDictionary> | undefined>)[locale];
    if (block) Object.assign(out, block);
  }
  Object.assign(out, trustPagesCopy[locale]);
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
