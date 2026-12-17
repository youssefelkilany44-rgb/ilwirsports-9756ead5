/**
 * Localized SEO helpers — slugs, titles, descriptions and FAQ copy per
 * locale. Falls back to English gracefully so a missing translation
 * never breaks the page.
 *
 * Translations stay tight on purpose: we ship enough to make crawlers
 * see localized intent (lang-specific title, FAQ Q&A, og:locale), then
 * widen the dictionary in follow-up slices market by market.
 */
import type { Lang, Locale, Country } from "./locales";
import { COUNTRIES, localesForCountry } from "./locales";

// ---------- Sport slug localization ----------

/**
 * `localizedSport[lang][canonicalSport]` returns the locally-natural
 * slug. Falls back to the canonical English slug if unknown.
 *
 * The canonical slug is the English lowercase form (`football`,
 * `futsal`, `padel`, ...). Localized slugs may diverge for SEO
 * (e.g. `tr` → `futbol`, `id` → `sepakbola`).
 */
const SPORT_BY_LANG: Partial<Record<Lang, Record<string, string>>> = {
  tr: { football: "futbol", basketball: "basketbol", tennis: "tenis", volleyball: "voleybol" },
  id: { football: "sepakbola" },
  fr: { football: "football", basketball: "basketball", tennis: "tennis" },
  de: { football: "fussball", basketball: "basketball", tennis: "tennis" },
  ja: { football: "sakka", basketball: "basuke", tennis: "tenisu" },
  ar: { football: "kurat-al-qadam", basketball: "kurat-al-salla", tennis: "tinis", padel: "padel" },
  ms: { football: "bola-sepak" },
};

const SPORT_DISPLAY_BY_LANG: Partial<Record<Lang, Record<string, string>>> = {
  tr: {
    futsal: "Futsal",
    football: "Futbol",
    basketball: "Basketbol",
    tennis: "Tenis",
    padel: "Padel",
  },
  id: {
    futsal: "Futsal",
    football: "Sepakbola",
    badminton: "Bulu Tangkis",
    basketball: "Bola Basket",
  },
  fr: { football: "Football", padel: "Padel", basketball: "Basketball", tennis: "Tennis" },
  de: { football: "Fußball", padel: "Padel", basketball: "Basketball", tennis: "Tennis" },
  ja: {
    football: "サッカー",
    basketball: "バスケットボール",
    tennis: "テニス",
    futsal: "フットサル",
  },
  ar: { football: "كرة القدم", basketball: "كرة السلة", tennis: "تنس", padel: "بادل" },
  ms: { football: "Bola Sepak", futsal: "Futsal", badminton: "Badminton" },
};

export function localizedSportSlug(canonical: string, lang: Lang): string {
  return SPORT_BY_LANG[lang]?.[canonical] ?? canonical;
}

export function localizedSportName(canonical: string, lang: Lang): string {
  const dict = SPORT_DISPLAY_BY_LANG[lang];
  if (dict?.[canonical]) return dict[canonical];
  return canonical.charAt(0).toUpperCase() + canonical.slice(1);
}

// ---------- City display names ----------
//
// City slugs stay in latin lowercase (SEO-stable across alphabets);
// only the display name flips per language.

const CITY_DISPLAY_BY_LANG: Partial<Record<Lang, Record<string, string>>> = {
  ar: {
    dubai: "دبي",
    "abu-dhabi": "أبو ظبي",
    sharjah: "الشارقة",
    riyadh: "الرياض",
    jeddah: "جدة",
    mecca: "مكة",
    medina: "المدينة",
    cairo: "القاهرة",
    alexandria: "الإسكندرية",
    doha: "الدوحة",
    "kuwait-city": "مدينة الكويت",
  },
  ja: { tokyo: "東京", osaka: "大阪", kyoto: "京都", yokohama: "横浜", fukuoka: "福岡" },
  tr: {
    istanbul: "İstanbul",
    ankara: "Ankara",
    izmir: "İzmir",
    antalya: "Antalya",
    bursa: "Bursa",
  },
};

export function localizedCityName(citySlug: string, lang: Lang): string {
  const dict = CITY_DISPLAY_BY_LANG[lang];
  if (dict?.[citySlug]) return dict[citySlug];
  return citySlug
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

// ---------- UI / SEO microcopy ----------

type CopyKeys =
  | "cityTitle"
  | "cityDescription"
  | "faqWhere"
  | "faqWhereA"
  | "faqCost"
  | "faqCostA"
  | "faqHost"
  | "faqHostA"
  | "marketHomeTitle"
  | "marketHomeDescription"
  | "nearMe"
  | "exploreNetwork";

type CopyFn = (vars: { sport: string; city: string; country: string; currency: string }) => string;

const COPY: Record<Lang, Partial<Record<CopyKeys, CopyFn | string>>> = {
  en: {
    cityTitle: (v) => `${v.sport} in ${v.city} — Sessions, Clubs & Hosts | ILWIR SPORTS`,
    cityDescription: (v) =>
      `Find ${v.sport.toLowerCase()} sessions, clubs, hosts and tournaments in ${v.city}, ${v.country}. Join open games or host your own on ILWIR.`,
    faqWhere: (v) => `Where can I play ${v.sport.toLowerCase()} in ${v.city}?`,
    faqWhereA: (v) =>
      `ILWIR lists ${v.sport.toLowerCase()} courts, sessions and clubs across ${v.city}. Open discover to see what's on this week.`,
    faqCost: (v) => `How much does a ${v.sport.toLowerCase()} session cost in ${v.city}?`,
    faqCostA: (v) =>
      `Most public ${v.sport.toLowerCase()} sessions on ILWIR are priced in ${v.currency} — hosts set the fee per game, you only pay what's listed.`,
    faqHost: (v) => `Can I host a ${v.sport.toLowerCase()} game in ${v.city}?`,
    faqHostA: () =>
      `Yes. Pick the court, set time / fee / capacity, and ILWIR handles RSVPs, check-ins and payments.`,
    marketHomeTitle: (v) => `Sports in ${v.country} | ILWIR SPORTS`,
    marketHomeDescription: (v) =>
      `Discover sessions, clubs, athletes and tournaments across ${v.country}. ILWIR connects players, organizers and communities in one place.`,
    nearMe: "Near me",
    exploreNetwork: "Explore the network",
  },
  ms: {
    cityTitle: (v) => `${v.sport} di ${v.city} — Sesi, Kelab & Hos | ILWIR SPORTS`,
    cityDescription: (v) =>
      `Cari sesi ${v.sport.toLowerCase()}, kelab, hos dan kejohanan di ${v.city}, ${v.country}. Sertai perlawanan terbuka atau jadi tuan rumah di ILWIR.`,
    faqWhere: (v) => `Di mana saya boleh bermain ${v.sport.toLowerCase()} di ${v.city}?`,
    faqWhereA: (v) =>
      `ILWIR menyenaraikan gelanggang, sesi dan kelab ${v.sport.toLowerCase()} di seluruh ${v.city}.`,
    faqCost: (v) => `Berapa kos sesi ${v.sport.toLowerCase()} di ${v.city}?`,
    faqCostA: (v) =>
      `Kebanyakan sesi awam ${v.sport.toLowerCase()} di ILWIR dihargakan dalam ${v.currency} — hos tetapkan yuran setiap perlawanan.`,
    faqHost: (v) => `Bolehkah saya jadi tuan rumah ${v.sport.toLowerCase()} di ${v.city}?`,
    faqHostA: () =>
      `Boleh. Pilih gelanggang, tetapkan masa, yuran dan kapasiti — ILWIR uruskan RSVP, daftar masuk dan pembayaran.`,
    marketHomeTitle: (v) => `Sukan di ${v.country} | ILWIR SPORTS`,
    marketHomeDescription: (v) =>
      `Terokai sesi, kelab, atlet dan kejohanan di seluruh ${v.country}. ILWIR menghubungkan pemain, penganjur dan komuniti.`,
    nearMe: "Berdekatan",
    exploreNetwork: "Terokai rangkaian",
  },
  ar: {
    cityTitle: (v) => `${v.sport} في ${v.city} — جلسات وأندية ومضيفون | ILWIR`,
    cityDescription: (v) =>
      `اعثر على جلسات ${v.sport} والأندية والبطولات في ${v.city}، ${v.country}. انضم إلى المباريات المفتوحة أو استضف مباراتك على ILWIR.`,
    faqWhere: (v) => `أين يمكنني لعب ${v.sport} في ${v.city}؟`,
    faqWhereA: (v) => `يعرض ILWIR ملاعب وجلسات وأندية ${v.sport} في جميع أنحاء ${v.city}.`,
    faqCost: (v) => `كم تكلفة جلسة ${v.sport} في ${v.city}؟`,
    faqCostA: (v) =>
      `معظم جلسات ${v.sport} العامة على ILWIR مسعّرة بـ ${v.currency} — يحدد المضيف الرسوم لكل مباراة.`,
    faqHost: (v) => `هل يمكنني استضافة مباراة ${v.sport} في ${v.city}؟`,
    faqHostA: () => `نعم. اختر الملعب وحدد الوقت والرسوم والسعة، وسيتولى ILWIR الحجوزات والدفع.`,
    marketHomeTitle: (v) => `الرياضة في ${v.country} | ILWIR`,
    marketHomeDescription: (v) =>
      `اكتشف الجلسات والأندية والرياضيين والبطولات في ${v.country}. يربط ILWIR اللاعبين والمنظمين والمجتمعات.`,
    nearMe: "بالقرب مني",
    exploreNetwork: "استكشف الشبكة",
  },
  tr: {
    cityTitle: (v) => `${v.city}'da ${v.sport} — Maçlar, Kulüpler & Organizatörler | ILWIR`,
    cityDescription: (v) =>
      `${v.city}, ${v.country}'da ${v.sport.toLowerCase()} maçları, kulüpleri ve turnuvaları bul. ILWIR'da açık maçlara katıl ya da kendi maçını düzenle.`,
    faqWhere: (v) => `${v.city}'da nerede ${v.sport.toLowerCase()} oynayabilirim?`,
    faqWhereA: (v) =>
      `ILWIR ${v.city} genelindeki ${v.sport.toLowerCase()} sahalarını, maçlarını ve kulüplerini listeler.`,
    faqCost: (v) => `${v.city}'da bir ${v.sport.toLowerCase()} maçı ne kadar?`,
    faqCostA: (v) =>
      `ILWIR'daki açık ${v.sport.toLowerCase()} maçları ${v.currency} cinsindendir — ücret organizatör tarafından belirlenir.`,
    faqHost: (v) => `${v.city}'da kendi ${v.sport.toLowerCase()} maçımı düzenleyebilir miyim?`,
    faqHostA: () =>
      `Evet. Sahayı, saati, ücreti ve kapasiteyi seç; ILWIR rezervasyon ve ödemeleri yönetir.`,
    marketHomeTitle: (v) => `${v.country}'da Spor | ILWIR`,
    marketHomeDescription: (v) =>
      `${v.country} genelinde maçları, kulüpleri, sporcuları ve turnuvaları keşfet. ILWIR oyuncuları, organizatörleri ve toplulukları birleştirir.`,
    nearMe: "Yakınımda",
    exploreNetwork: "Ağı keşfet",
  },
  id: {
    cityTitle: (v) => `${v.sport} di ${v.city} — Sesi, Klub & Host | ILWIR`,
    cityDescription: (v) =>
      `Temukan sesi ${v.sport.toLowerCase()}, klub, dan turnamen di ${v.city}, ${v.country}. Gabung pertandingan terbuka atau jadi host di ILWIR.`,
    faqWhere: (v) => `Di mana saya bisa bermain ${v.sport.toLowerCase()} di ${v.city}?`,
    faqWhereA: (v) =>
      `ILWIR menampilkan lapangan, sesi, dan klub ${v.sport.toLowerCase()} di seluruh ${v.city}.`,
    faqCost: (v) => `Berapa biaya sesi ${v.sport.toLowerCase()} di ${v.city}?`,
    faqCostA: (v) =>
      `Sebagian besar sesi ${v.sport.toLowerCase()} publik di ILWIR dihargai dalam ${v.currency} — host menetapkan biaya per pertandingan.`,
    faqHost: (v) => `Bisakah saya menjadi host pertandingan ${v.sport.toLowerCase()} di ${v.city}?`,
    faqHostA: () =>
      `Bisa. Pilih lapangan, atur waktu, biaya, dan kapasitas — ILWIR menangani RSVP dan pembayaran.`,
    marketHomeTitle: (v) => `Olahraga di ${v.country} | ILWIR`,
    marketHomeDescription: (v) =>
      `Jelajahi sesi, klub, atlet, dan turnamen di seluruh ${v.country}. ILWIR menghubungkan pemain, penyelenggara, dan komunitas.`,
    nearMe: "Dekat saya",
    exploreNetwork: "Jelajahi jaringan",
  },
  ja: {
    cityTitle: (v) => `${v.city}の${v.sport} — セッション・クラブ・主催者 | ILWIR`,
    cityDescription: (v) =>
      `${v.country}・${v.city}の${v.sport}セッション、クラブ、トーナメントを見つけよう。ILWIRで参加・主催。`,
    faqWhere: (v) => `${v.city}で${v.sport}はどこでできますか？`,
    faqWhereA: (v) =>
      `ILWIRは${v.city}全域の${v.sport}コート、セッション、クラブを掲載しています。`,
    faqCost: (v) => `${v.city}の${v.sport}セッションの料金は？`,
    faqCostA: (v) =>
      `ILWIRの公開${v.sport}セッションは${v.currency}建てで、主催者が料金を設定します。`,
    faqHost: (v) => `${v.city}で${v.sport}を主催できますか？`,
    faqHostA: () => `はい。コート、時間、料金、定員を選ぶだけで、ILWIRが予約と支払いを処理します。`,
    marketHomeTitle: (v) => `${v.country}のスポーツ | ILWIR`,
    marketHomeDescription: (v) =>
      `${v.country}全土のセッション、クラブ、アスリート、トーナメントを発見。ILWIRが選手・主催者・コミュニティをつなぎます。`,
    nearMe: "近くで",
    exploreNetwork: "ネットワークを探索",
  },
  zh: { nearMe: "附近", exploreNetwork: "探索网络" },
  ta: { nearMe: "என் அருகில்", exploreNetwork: "வலையமைப்பை ஆராய்க" },
  ur: { nearMe: "میرے قریب", exploreNetwork: "نیٹ ورک دریافت کریں" },
  fr: {
    cityTitle: (v) => `${v.sport} à ${v.city} — Sessions, Clubs & Organisateurs | ILWIR`,
    cityDescription: (v) =>
      `Trouvez des sessions, clubs et tournois de ${v.sport.toLowerCase()} à ${v.city}, ${v.country}.`,
    faqWhere: (v) => `Où jouer au ${v.sport.toLowerCase()} à ${v.city} ?`,
    faqWhereA: (v) =>
      `ILWIR référence les terrains, sessions et clubs de ${v.sport.toLowerCase()} dans tout ${v.city}.`,
    faqCost: (v) => `Combien coûte une session de ${v.sport.toLowerCase()} à ${v.city} ?`,
    faqCostA: (v) =>
      `Les sessions publiques sont en ${v.currency} — l'organisateur fixe le prix par match.`,
    faqHost: (v) => `Puis-je organiser une session de ${v.sport.toLowerCase()} à ${v.city} ?`,
    faqHostA: () =>
      `Oui. Choisissez le terrain, l'heure, le prix et la capacité — ILWIR gère réservations et paiements.`,
    marketHomeTitle: (v) => `Sport en ${v.country} | ILWIR`,
    marketHomeDescription: (v) =>
      `Découvrez sessions, clubs, athlètes et tournois à travers ${v.country}.`,
    nearMe: "Près de moi",
    exploreNetwork: "Explorer le réseau",
  },
  de: {
    cityTitle: (v) => `${v.sport} in ${v.city} — Sessions, Clubs & Organisatoren | ILWIR`,
    cityDescription: (v) =>
      `Finde ${v.sport.toLowerCase()}-Sessions, Clubs und Turniere in ${v.city}, ${v.country}.`,
    faqWhere: (v) => `Wo kann ich in ${v.city} ${v.sport.toLowerCase()} spielen?`,
    faqWhereA: (v) =>
      `ILWIR listet Plätze, Sessions und Clubs für ${v.sport.toLowerCase()} in ganz ${v.city}.`,
    faqCost: (v) => `Was kostet eine ${v.sport.toLowerCase()}-Session in ${v.city}?`,
    faqCostA: (v) =>
      `Öffentliche Sessions sind in ${v.currency} — der Organisator legt den Preis fest.`,
    faqHost: (v) => `Kann ich in ${v.city} ein ${v.sport.toLowerCase()}-Match organisieren?`,
    faqHostA: () =>
      `Ja. Wähle Platz, Zeit, Preis und Kapazität — ILWIR übernimmt Anmeldungen und Zahlungen.`,
    marketHomeTitle: (v) => `Sport in ${v.country} | ILWIR`,
    marketHomeDescription: (v) =>
      `Entdecke Sessions, Clubs, Athleten und Turniere in ganz ${v.country}.`,
    nearMe: "In meiner Nähe",
    exploreNetwork: "Netzwerk erkunden",
  },
  es: { nearMe: "Cerca de mí", exploreNetwork: "Explorar la red" },
};

function resolve(lang: Lang, key: CopyKeys, vars: Parameters<CopyFn>[0]): string {
  const v = COPY[lang]?.[key];
  if (typeof v === "function") return v(vars);
  if (typeof v === "string") return v;
  const fallback = COPY.en[key];
  if (typeof fallback === "function") return fallback(vars);
  return (fallback as string) ?? "";
}

export function t(lang: Lang, key: CopyKeys, vars: Partial<Parameters<CopyFn>[0]> = {}): string {
  return resolve(lang, key, {
    sport: vars.sport ?? "",
    city: vars.city ?? "",
    country: vars.country ?? "",
    currency: vars.currency ?? "",
  });
}

// ---------- Country / currency helpers ----------

import { countryProfile } from "./locales";

export function countryDisplayName(country: Country, _lang: Lang): string {
  return countryProfile(country)?.name ?? country;
}

export function localeCurrency(locale: Locale): string {
  return locale.currency;
}

// ---------- Path builders ----------

import { localePathPrefix, isLocaleSegment } from "./locales";
import { APP_ORIGIN } from "./routes";

export const localizedPath = {
  marketHome: (locale: Locale) => localePathPrefix(locale),
  sportCity: (locale: Locale, sportSlug: string, citySlug: string) =>
    `${localePathPrefix(locale)}/${sportSlug}-${citySlug}`,
  club: (locale: Locale, slug: string) => `${localePathPrefix(locale)}/club/${slug}`,
  tournament: (locale: Locale, id: string) => `${localePathPrefix(locale)}/tournament/${id}`,
  session: (locale: Locale, slug: string) => `${localePathPrefix(locale)}/session/${slug}`,
  user: (locale: Locale, handle: string) => `${localePathPrefix(locale)}/u/${handle}`,
  nearMe: (locale: Locale) => `${localePathPrefix(locale)}/discover/near-me`,
};

// ---------- hreflang twin detection ----------

import { parseSportCitySlug } from "./seo-public.functions";

/**
 * The legacy sport-city slug parser contains only Malaysia and UK cities.
 * Do not let a locale prefix relabel Kuala Lumpur as Japan/Kuwait or
 * London as Malaysia; those cross-market duplicates confuse crawlers.
 * A few smaller legacy UK cities are not in the country picker registry.
 */
const LEGACY_UK_CITIES = new Set([
  "london",
  "manchester",
  "birmingham",
  "liverpool",
  "leeds",
  "glasgow",
  "edinburgh",
  "bristol",
  "nottingham",
  "sheffield",
  "cardiff",
  "newcastle",
  "southampton",
  "coventry",
  "leicester",
]);

export function countryForLegacyCitySlug(citySlug: string): Country {
  if (LEGACY_UK_CITIES.has(citySlug)) return "GB";
  // The country registry is the authority for every recognized city: a
  // Singapore or Jakarta club city belongs to its own market, so its locale
  // twins, market guard and hreflang cluster resolve there. Unrecognized
  // slugs keep the legacy Malaysia default (pre-registry city URLs were
  // all Malaysian).
  const known = COUNTRIES.find((market) => market.cities.includes(citySlug));
  return known?.country ?? "MY";
}

/**
 * True when `/en-my{path}` and `/ms-my{path}` resolve to a real 200 page.
 * Only the market home, public session / club / tournament pages and valid
 * sport-city landings have locale twins; every other `/{locale}/x` falls
 * into `$locale.$sportCity` and 404s, so it must never be advertised as an
 * hreflang alternate. `/u/*` is excluded on purpose: the locale twin is a
 * redirect to `/u/{handle}`, and hreflang targets must be 200 pages.
 */
export function hasLocaleTwin(path: string): boolean {
  const trimmed = path.replace(/\/+$/, "") || "/";
  const p = trimmed.replace(/^\/(en|ms)-my(?=\/|$)/, "") || "/";
  if (p === "/") return true;
  if (/^\/(session|club|tournament)\/[^/]+$/.test(p)) return true;
  const single = p.match(/^\/([^/]+)$/);
  return !!single && parseSportCitySlug(single[1]) !== null;
}

// ---------- hreflang cluster ----------

/**
 * The seven languages the app serves, each mapped to its primary-market
 * locale code (BCP-47). This is the canonical hreflang set advertised for
 * every indexable page. Kept in sync with `LOCALE_TO_BCP47`
 * (src/lib/ask-ilwir/voice-locale.ts) and the country registry in
 * src/lib/locales.ts — each code here is a served locale segment.
 */
/**
 * 2026-12-17: there is no longer a suppression set or a canonical-redirect set.
 *
 * Both existed because the locale-prefixed city and club pages serve
 * `noindex, follow` (measured that day: /ms-my/futsal-kuala-lumpur and
 * /ms-my/club/kl-fc both answer 200 with that tag). Suppressing two codes
 * globally also suppressed them on the locale HOME pages, which carry no
 * robots meta at all and are self-canonical - so the cluster was hiding two
 * pages that deserve to be in it. The honest fix is per-path: only the home
 * cluster is advertised (see buildHreflangAlternates), and every noindex twin
 * is left out entirely instead of being half-advertised.
 */


export const HREFLANG_LOCALES: readonly string[] = [
  "en-MY",
  "ms-MY",
  "ar-SA",
  "id-ID",
  "tr-TR",
  "ur-PK",
  "fr-FR",
];

/**
 * Strip a leading `/{lang}-{country}` segment when it is a served locale, so
 * alternates never stack (`/en-my/en-my/...`). A locale-SHAPED segment we do
 * not serve (say `/de-de`) is left intact — it is not one of our twins.
 */
export function stripLocalePrefix(path: string): string {
  const trimmed = path.replace(/\/+$/, "") || "/";
  const m = trimmed.match(/^\/([a-z]{2}-[a-z]{2})(?=\/|$)/i);
  if (m && isLocaleSegment(m[1])) {
    const rest = trimmed.slice(m[0].length);
    return rest === "" ? "/" : rest;
  }
  return trimmed;
}

/**
 * The reciprocal hreflang cluster for a canonical, un-prefixed path.
 *
 * Emits all seven locale alternates plus `x-default` pointing at the
 * un-prefixed canonical — the SAME set from every page in the cluster, so
 * crawlers see one reciprocal group with a single x-default (D-335/D-336).
 *
 * Returns `[]` when no locale twin resolves for the path: advertising a
 * locale URL that 404s is worse than silence (D-337 — /store, the PDP and
 * /login are intentionally single-locale and carry no alternates).
 */
/**
 * The un-prefixed `/{sport}-{city}` URL answers 200 only for the cities
 * with a static route file (src/routes/<sport>-<city>.tsx); the dynamic
 * `/$sportCity` route is shadowed by `/$locale`, so every other
 * un-prefixed sport-city URL goes through the dead-url policy and 410s.
 * x-default must never advertise a 410 (live defect: /en-gb/football-london
 * pointed x-default at /football-london, a 410), so cities outside this
 * set point x-default at their market's first locale twin instead.
 */
const SERVED_UNPREFIXED_SPORT_CITY = new Set([
  "futsal-kuala-lumpur",
  "football-kuala-lumpur",
  "badminton-kuala-lumpur",
  "badminton-petaling-jaya",
  "padel-subang",
]);

export function buildHreflangAlternates(
  canonicalPath: string,
): { rel: "alternate"; hrefLang: string; href: string }[] {
  const path = stripLocalePrefix(canonicalPath);
  if (!hasLocaleTwin(path)) return [];
  // 2026-12-17: only the home page advertises a cluster. Every other twin
  // (/club/*, /session/*, /tournament/*, /<sport>-<city>) serves
  // `noindex, follow` on the deployed site, so naming it as an alternate would
  // promise a crawler a page we then tell it to drop. The eight home URLs
  // carry no robots meta and are self-canonical, so they are the honest set.
  if (path !== "/") return [];
  const suffix = path === "/" ? "" : path;
  // City pages are not interchangeable across countries. Advertise only
  // actual same-country translations; global 7-language hreflang remains
  // appropriate for country-independent public club/session pages.
  const singleSlug = path.match(/^\/([^/]+)$/)?.[1];
  const city = singleSlug ? parseSportCitySlug(singleSlug) : null;
  const localeCodes = city
    ? localesForCountry(countryForLegacyCitySlug(city.citySlug)).map((l) => l.code)
    : HREFLANG_LOCALES;
  const advertised = localeCodes;
  const alternates = advertised.map((code) => ({
    rel: "alternate" as const,
    hrefLang: code,
    href: `${APP_ORIGIN}/${code.toLowerCase()}${suffix}`,
  }));
  const xDefaultHref =
    city && !SERVED_UNPREFIXED_SPORT_CITY.has(`${city.sportSlug}-${city.citySlug}`)
      ? `${APP_ORIGIN}/${(advertised[0] ?? localeCodes[0]).toLowerCase()}${suffix}`
      : `${APP_ORIGIN}${suffix || "/"}`;
  alternates.push({
    rel: "alternate" as const,
    hrefLang: "x-default",
    href: xDefaultHref,
  });
  return alternates;
}

