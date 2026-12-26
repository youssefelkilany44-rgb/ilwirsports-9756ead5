import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SHIPPING_TIME_UNCONFIRMED } from "@/lib/shipping-wording";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: "ILWIR Sports — Play. Connect. Shop. Wherever you are." },
      {
        name: "description",
        content:
          "ILWIR SPORTS brings sports communities and a curated sports store together. Choose your country to see exactly what is available where you are, in English and Arabic.",
      },
      { property: "og:title", content: "ILWIR Sports — Play. Connect. Shop. Wherever you are." },
      { property: "og:url", content: "https://ilwirsports.app/welcome" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/welcome" }],
  }),
  component: WelcomePage,
});

type Lang = "en" | "ar";
type CountryCode = "" | "my" | "sg" | "bn" | "th" | "id" | "other";

const LINKS = {
  store: "/store",
  suppliers: "/suppliers",
  sessions: "/sessions",
  clubs: "/clubs",
  football: "/sports/football",
  futsal: "/sports/futsal",
  badminton: "/sports/badminton",
  pickleball: "/sports/pickleball",
  padel: "/sports/padel",
  energy: "/product/ilwir-obsidian-energy",
  set: "/product/5-in-1-football-set",
  pdf: "/product/25-quranic-duas-for-kids-easy-to-master",
  privacy: "/privacy",
  terms: "/terms",
};

const IMAGES = {
  energy:
    "https://lxocqxpbdedfnqkhuxco.supabase.co/storage/v1/object/public/store-assets/products/img-57af6e56-84e5-48e8-a56b-62c9b4fbbae0-1600.webp",
  set: "https://lxocqxpbdedfnqkhuxco.supabase.co/storage/v1/object/public/store-assets/products/img-478d1727-6048-41b8-8de0-bffdc4a06d77-1600.webp",
  pdf: "https://lxocqxpbdedfnqkhuxco.supabase.co/storage/v1/object/public/store-assets/products/img-9f9843f1-a543-46ee-a6bc-b6b111fce60b-1600.webp",
};

const COUNTRY_NAMES: Record<Lang, Record<Exclude<CountryCode, "" | "other">, string>> = {
  en: { my: "Malaysia", sg: "Singapore", bn: "Brunei", th: "Thailand", id: "Indonesia" },
  ar: { my: "ماليزيا", sg: "سنغافورة", bn: "بروناي", th: "تايلاند", id: "إندونيسيا" },
};

const COUNTRIES: { value: Exclude<CountryCode, "">; label: Record<Lang, string> }[] = [
  { value: "my", label: { en: "Malaysia", ar: "ماليزيا" } },
  { value: "sg", label: { en: "Singapore", ar: "سنغافورة" } },
  { value: "bn", label: { en: "Brunei", ar: "بروناي" } },
  { value: "th", label: { en: "Thailand", ar: "تايلاند" } },
  { value: "id", label: { en: "Indonesia", ar: "إندونيسيا" } },
  { value: "other", label: { en: "Other country / not listed", ar: "بلد آخر / غير مدرج" } },
];

const COPY: Record<Lang, Record<string, string>> = {
  en: {
    tagline: "Play. Connect. Shop.",
    switchLabel: "Language",
    headLead: "Play. Connect. Shop.",
    headTail: "Wherever you are.",
    intro:
      "ILWIR SPORTS brings sports communities and a curated sports store together. Choose your country below to see exactly what is available where you are.",
    actionExplore: "Explore Sports",
    actionShop: "Shop Products",
    actionSupplier: "Apply to Become a Supplier",
    pickerLabel: "Choose your country",
    selectEmpty: "Select a country",
    pickerPrompt: "Choose a country to see the store's exact availability.",
    physicalMy: "Physical products — store listings for Malaysia",
    physicalListed: "Physical products — store listings for {country}",
    digital: "Digital products",
    sessions: "Sports activities & clubs (by city)",
    sessionsNote:
      "Sports activities and clubs are listed by city and change as hosts publish them. Browse current sports activities and clubs by city.",
    browseSessions: "Browse sports activities",
    browseClubs: "Browse clubs",
    otherNotice:
      "No physical products are listed for delivery to your country yet. The store currently lists delivery to Malaysia, Singapore, Brunei, Thailand and Indonesia only.",
    audTitle: "Who ILWIR SPORTS is for",
    aud1Title: "Customers",
    aud1Body: "Sports products, clear delivered prices, tracking, support.",
    aud2Title: "Players & clubs",
    aud2Body:
      "For players, coaches and clubs: join the ILWIR SPORTS community. Organise a match, create a club and play with your team.",
    aud3Title: "Suppliers",
    aud3Body:
      "Sell sports products? Apply to become an ILWIR SPORTS supplier. Applications are reviewed, and terms agreed before products are listed.",
    audFootnote: "Activities, products and delivery options vary by location.",
    sportsTitle: "Explore sports",
    sportFootballFutsal: "Football & Futsal",
    sportFootball: "Football",
    sportFutsal: "Futsal",
    sportBadminton: "Badminton",
    sportPickleball: "Pickleball",
    sportPadel: "Padel",
    findSession: "Find sports activities",
    findClub: "Find a club",
    viewProduct: "View product",
    footNote:
      "Availability and prices are as listed on ilwirsports.app on 26 December 2026 and can change. Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    footOperator: "ILWIR SPORTS is operated by KILANY (M) SDN BHD, Malaysia.",
    privacy: "Privacy",
    terms: "Terms",
    fresh: "Page version 5 · Updated 26 December 2026",
    energyName: "ILWIR Obsidian Energy",
    energyBadge: "Pre-order",
    energyPriceLead: "From MYR 35",
    energyPriceRest: "Signal Jersey MYR 35 · Match Kit MYR 75 · Complete Player System MYR 110",
    energyAlt: "ILWIR Obsidian Energy football jersey",
    setName: "5-in-1 Football Set",
    setPriceLead: "From MYR 39",
    setPriceRest: "1 set MYR 39 · 2 sets MYR 69 · 3 sets MYR 99",
    setAlt: "5-in-1 Football Set product image",
    pdfName: "25 Qur’anic Duas for Kids — Easy to Master (Free PDF)",
    pdfPriceLead: "Free",
    pdfAlt: "Cover of the free PDF 25 Qur’anic Duas for Kids — Easy to Master",
    pdfMeta: "Digital PDF download — no physical shipping",
    shipsTo: "Ships to Malaysia, Singapore, Brunei, Thailand and Indonesia.",
    energyMetaShips: "Ships to Malaysia, Singapore, Brunei, Thailand and Indonesia for this item.",
    setMetaShips: "A delivery time for this item is not listed.",
    international: "International shipping calculated at checkout.",
  },
  ar: {
    tagline: "العب. تواصل. تسوّق.",
    switchLabel: "اللغة",
    headLead: "العب. تواصل. تسوّق.",
    headTail: "أينما كنت.",
    intro:
      "تجمع ILWIR SPORTS بين المجتمعات الرياضية ومتجر رياضي منتقًى. اختر بلدك أدناه لتعرف بالضبط ما هو متاح حيث أنت.",
    actionExplore: "استكشف الرياضات",
    actionShop: "تسوّق المنتجات",
    actionSupplier: "قدّم طلبًا لتصبح مورّدًا",
    pickerLabel: "اختر بلدك",
    selectEmpty: "اختر بلدًا",
    pickerPrompt: "اختر بلدًا لعرض التوفر الدقيق من المتجر.",
    physicalMy: "المنتجات المادية — ما يذكره المتجر للتوصيل إلى ماليزيا",
    physicalListed: "المنتجات المادية — ما يذكره المتجر للتوصيل إلى {country}",
    digital: "المنتجات الرقمية",
    sessions: "الأنشطة الرياضية والأندية (حسب المدينة)",
    sessionsNote:
      "تُعرض الأنشطة الرياضية والأندية حسب المدينة وتتغير بحسب ما ينشره المنظّمون. تصفّح الأنشطة الرياضية والأندية الحالية حسب المدينة.",
    browseSessions: "تصفّح الأنشطة الرياضية",
    browseClubs: "تصفّح الأندية",
    otherNotice:
      "لا توجد حاليًا منتجات مادية مدرجة للتوصيل إلى بلدك. يذكر المتجر التوصيل إلى ماليزيا وسنغافورة وبروناي وتايلاند وإندونيسيا فقط.",
    audTitle: "لمن ILWIR SPORTS",
    aud1Title: "العملاء",
    aud1Body: "منتجات رياضية، أسعار نهائية واضحة، تتبّع للطلب، ودعم.",
    aud2Title: "اللاعبون والأندية",
    aud2Body:
      "للّاعبين والمدربين والنوادي: انضموا إلى مجتمع ILWIR SPORTS. نظّم مباراة، أنشئ ناديًا، وشارك مع فريقك.",
    aud3Title: "المورّدون",
    aud3Body:
      "هل تبيع منتجات رياضية؟ تقدّم لتصبح موردًا لدى ILWIR SPORTS. تخضع الطلبات للمراجعة والاتفاق قبل نشر المنتجات.",
    audFootnote: "تختلف الأنشطة والمنتجات وخيارات التوصيل حسب موقعك.",
    sportsTitle: "استكشف الرياضات",
    sportFootballFutsal: "كرة القدم وكرة الصالات",
    sportFootball: "كرة القدم",
    sportFutsal: "كرة الصالات",
    sportBadminton: "الريشة الطائرة",
    sportPickleball: "البيكلبول",
    sportPadel: "البادل",
    findSession: "اعثر على نشاط رياضي",
    findClub: "ابحث عن نادٍ",
    viewProduct: "عرض المنتج",
    footNote:
      "الأسعار والتوفر كما هي مدرجة على ilwirsports.app بتاريخ 26 ديسمبر 2026 وقابلة للتغيير. مدة تجهيز الطلب والتوصيل لم تُؤكَّد بعد. تواصل معنا لمعرفة التقدير قبل الطلب.",
    footOperator: "تُدار ILWIR SPORTS بواسطة KILANY (M) SDN BHD، ماليزيا.",
    privacy: "سياسة الخصوصية",
    terms: "الشروط والأحكام",
    fresh: "إصدار الصفحة 5 · آخر تحديث 26 ديسمبر 2026",
    energyName: "ILWIR Obsidian Energy",
    energyBadge: "طلب مسبق",
    energyPriceLead: "من MYR 35",
    energyPriceRest:
      "Signal Jersey MYR 35 · Match Kit MYR 75 · Complete Player System MYR 110",
    energyAlt: "قميص ILWIR Obsidian Energy لكرة القدم",
    setName: "5-in-1 Football Set",
    setPriceLead: "من MYR 39",
    setPriceRest: "طقم واحد MYR 39 · طقمان MYR 69 · ثلاثة أطقم MYR 99",
    setAlt: "صورة طقم كرة القدم 5 في 1",
    pdfName: "25 Qur’anic Duas for Kids — Easy to Master (Free PDF)",
    pdfPriceLead: "مجاني",
    pdfAlt: "غلاف ملف PDF المجاني 25 Qur’anic Duas for Kids — Easy to Master",
    pdfMeta: "ملف PDF رقمي للتحميل — بلا شحن مادي",
    shipsTo: "نشحن إلى ماليزيا وسنغافورة وبروناي وتايلاند وإندونيسيا.",
    energyMetaShips: "منتج يُشحن إلى ماليزيا وسنغافورة وبروناي وتايلاند وإندونيسيا.",
    setMetaShips: "لا توجد مدة توصيل مذكورة لهذا المنتج.",
    international: "تُحسب تكلفة الشحن الدولي عند الدفع.",
  },
};

interface ProductCardItem {
  name: string;
  badge?: string;
  priceLead: string;
  priceRest?: string;
  alt: string;
  meta: string;
  extra?: string;
  image: string;
  link: string;
}

const WELCOME_CSS = `
.wl-root { background: #fafbf8; color: #17251f; min-height: 100dvh; font-family: Inter, "IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
.wl-wrap { max-width: 72rem; margin: 0 auto; padding: 1.25rem 1.1rem 2.5rem; display: grid; gap: 2.25rem; }
.wl-topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-bottom: 1.1rem; border-bottom: 1px solid #d7e0d9; }
.wl-brand { display: flex; align-items: center; gap: 0.7rem; min-width: 0; }
.wl-mark { flex: none; width: 2.1rem; height: 2.1rem; border-radius: 0.7rem; background: #00875a; display: grid; place-items: center; color: #ffffff; }
.wl-mark svg { width: 1.05rem; height: 1.05rem; }
.wl-brand-name { font-weight: 800; font-size: 0.95rem; letter-spacing: 0.09em; line-height: 1.15; text-transform: uppercase; }
.wl-brand-tag { font-size: 0.78rem; color: #45564e; line-height: 1.25; }
.wl-lang { flex: none; display: inline-flex; gap: 2px; padding: 3px; border: 1px solid #d7e0d9; border-radius: 999px; background: #ffffff; }
.wl-lang button { min-height: 44px; min-width: 3.6rem; padding: 0 0.9rem; border: 0; border-radius: 999px; background: transparent; color: #17251f; font-weight: 600; font-size: 0.92rem; cursor: pointer; }
.wl-lang button[aria-pressed="true"] { background: #00875a; color: #ffffff; }
.wl-hero { display: grid; gap: 1.5rem; }
.wl-h1 { margin: 0; font-size: clamp(2.5rem, 8.4vw, 4.25rem); font-weight: 800; line-height: 1.03; letter-spacing: -0.035em; }
.wl-h1-tail { display: block; color: #006b48; }
.wl-intro { margin: 0; max-width: 46ch; font-size: clamp(1.02rem, 1.6vw, 1.14rem); line-height: 1.6; color: #45564e; }
.wl-actions { display: grid; gap: 0.75rem; }
.wl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 52px; padding: 0.8rem 1.35rem; border: 1.5px solid transparent; border-radius: 0.9rem; font-weight: 700; font-size: 1rem; line-height: 1.2; text-align: center; text-decoration: none; cursor: pointer; }
.wl-btn-primary { background: #00875a; color: #ffffff; }
.wl-btn-outline { background: #ffffff; color: #17251f; border-color: #55635c; }
.wl-picker { border: 1px solid #d7e0d9; border-radius: 1.5rem; background: #ffffff; box-shadow: 0 1px 2px rgb(23 37 31 / 6%), 0 18px 36px -24px rgb(23 37 31 / 30%); overflow: hidden; }
.wl-picker-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.9rem 1.5rem; padding: 1.15rem 1.25rem; background: #eaf4ef; border-bottom: 1px solid #c3dccf; }
.wl-picker-label { font-weight: 700; font-size: 1.05rem; }
.wl-select-wrap { position: relative; flex: 1 1 14rem; max-width: 24rem; }
.wl-select { appearance: none; -webkit-appearance: none; width: 100%; min-height: 50px; padding: 0.7rem 2.6rem 0.7rem 1rem; border: 1.5px solid #55635c; border-radius: 0.9rem; background: #ffffff; color: #17251f; font-weight: 600; font-size: 1rem; cursor: pointer; }
.wl-picker-body { display: grid; gap: 1.5rem; padding: 1.25rem; }
.wl-prompt { margin: 0; max-width: 60ch; font-size: 1.02rem; color: #45564e; }
.wl-panel { display: grid; gap: 1.75rem; }
.wl-group { display: grid; gap: 0.9rem; }
.wl-group + .wl-group { padding-top: 1.75rem; border-top: 1px solid #d7e0d9; }
.wl-group-title { display: flex; align-items: center; gap: 0.6rem; margin: 0; font-size: 1.05rem; font-weight: 700; line-height: 1.3; }
.wl-group-title::before { content: ""; flex: none; width: 1.1rem; height: 2px; border-radius: 2px; background: #c7a34b; }
.wl-cards { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); }
.wl-cards-single { grid-template-columns: minmax(0, 1fr); }
.wl-card { display: grid; border: 1px solid #d7e0d9; border-radius: 1.15rem; background: #ffffff; overflow: hidden; color: #17251f; text-decoration: none; }
.wl-card-media { display: block; aspect-ratio: 16 / 10; overflow: hidden; background: #eef2ef; }
.wl-card-media img { width: 100%; height: 100%; object-fit: cover; }
.wl-card-body { display: grid; gap: 0.45rem; padding: 1.05rem 1.1rem 1.15rem; align-content: start; }
.wl-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 0.65rem; }
.wl-card-name { font-size: 1.05rem; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; }
.wl-badge { flex: none; padding: 0.22rem 0.65rem; border: 1px solid #c7a34b; border-radius: 999px; background: #f6efdd; color: #17251f; font-size: 0.78rem; font-weight: 700; line-height: 1.4; white-space: nowrap; }
.wl-price { font-size: 0.95rem; line-height: 1.5; color: #17251f; overflow-wrap: anywhere; }
.wl-meta { font-size: 0.9rem; line-height: 1.55; color: #45564e; overflow-wrap: anywhere; }
.wl-card-cta { font-size: 0.9rem; font-weight: 700; color: #006b48; }
.wl-sessions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.15rem 1.25rem; border: 1px solid #c3dccf; border-radius: 1.05rem; background: #eaf4ef; }
.wl-sessions p { margin: 0; flex: 1 1 22rem; max-width: 54ch; font-size: 0.98rem; line-height: 1.55; }
.wl-sessions-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.wl-notice { padding: 1.15rem 1.25rem; border: 1px solid #c7a34b; border-radius: 1.05rem; background: #f6efdd; }
.wl-notice p { margin: 0; font-size: 1rem; font-weight: 500; line-height: 1.55; }
.wl-panel-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; padding-top: 1.25rem; border-top: 1px solid #d7e0d9; }
.wl-section { display: grid; gap: 1.25rem; }
.wl-section-title { margin: 0; font-size: clamp(1.6rem, 3.4vw, 2.1rem); font-weight: 800; line-height: 1.15; letter-spacing: -0.03em; }
.wl-aud-grid { display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); }
.wl-aud { display: grid; gap: 0.45rem; align-content: start; padding-top: 1rem; border-top: 2px solid #c7a34b; }
.wl-aud h3 { margin: 0; font-size: 1.15rem; font-weight: 700; line-height: 1.25; }
.wl-aud p { margin: 0; font-size: 0.98rem; line-height: 1.55; color: #45564e; }
.wl-aud .wl-btn { margin-top: 0.4rem; justify-self: start; }
.wl-aud-foot { margin: 0; max-width: 70ch; font-size: 0.95rem; line-height: 1.55; color: #45564e; }
.wl-sport-grid { display: grid; gap: 0.85rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
.wl-sport { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: 68px; padding: 1rem 1.15rem; border: 1px solid #d7e0d9; border-radius: 1.05rem; background: #ffffff; color: #17251f; text-decoration: none; font-weight: 700; font-size: 1.05rem; line-height: 1.25; }
.wl-sport-dual { flex-direction: column; align-items: flex-start; gap: 0.6rem; }
.wl-sport-name { margin: 0; font: inherit; }
.wl-sport-links { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; font-size: 0.95rem; font-weight: 600; }
.wl-sport-links a { display: inline-flex; align-items: center; min-height: 44px; color: #006b48; }
.wl-link-row { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.wl-foot { display: grid; gap: 0.6rem; padding-top: 1.5rem; border-top: 1px solid #d7e0d9; color: #45564e; font-size: 0.9rem; line-height: 1.6; }
.wl-foot p { margin: 0; max-width: 76ch; }
.wl-foot a { color: #006b48; font-weight: 600; }
@media (min-width: 30rem) { .wl-actions { display: flex; flex-wrap: wrap; } }
@media (min-width: 40rem) { .wl-picker-head { padding: 1.35rem 1.75rem; } .wl-picker-body { padding: 1.75rem; gap: 1.75rem; } }
@media (min-width: 64rem) { .wl-hero { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 3rem; align-items: end; } }
.wl-root[dir="rtl"] .wl-card-name, .wl-root[dir="rtl"] .wl-h1, .wl-root[dir="rtl"] .wl-section-title { letter-spacing: 0; }
`;

function Arrow() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="15"
      height="15"
      aria-hidden="true"
      focusable="false"
      style={{ marginInlineStart: "0.35rem", verticalAlign: "-0.15em" }}
    >
      <path
        d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ProductCard({ item, cta }: { item: ProductCardItem; cta: string }) {
  return (
    <a className="wl-card" href={item.link}>
      <span className="wl-card-media">
        <img src={item.image} alt={item.alt} width={800} height={500} loading="lazy" decoding="async" />
      </span>
      <span className="wl-card-body">
        <span className="wl-card-head">
          <span className="wl-card-name">{item.name}</span>
          {item.badge ? <span className="wl-badge">{item.badge}</span> : null}
        </span>
        <span className="wl-price">
          <strong>{item.priceLead}</strong>
          {item.priceRest ? ` — ${item.priceRest}` : ""}
        </span>
        <span className="wl-meta">{item.meta}</span>
        {item.extra ? <span className="wl-meta">{item.extra}</span> : null}
        <span className="wl-card-cta">
          {cta}
          <Arrow />
        </span>
      </span>
    </a>
  );
}

function WelcomePage() {
  const [lang, setLang] = useState<Lang>("en");
  const [country, setCountry] = useState<CountryCode>("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("ilwir-lang");
      if (stored === "ar" || stored === "en") setLang(stored);
    } catch {
      /* storage may be blocked; English stays the default */
    }
  }, []);

  const switchLang = (next: Lang) => {
    setLang(next);
    try {
      window.localStorage.setItem("ilwir-lang", next);
    } catch {
      /* ignore */
    }
  };

  const c = COPY[lang];
  const shippingWording = SHIPPING_TIME_UNCONFIRMED[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";
  const countryName =
    country && country !== "other"
      ? COUNTRY_NAMES[lang][country as Exclude<CountryCode, "" | "other">]
      : "";

  const energyCard: ProductCardItem = {
    name: c.energyName,
    badge: c.energyBadge,
    priceLead: c.energyPriceLead,
    priceRest: c.energyPriceRest,
    alt: c.energyAlt,
    meta: shippingWording,
    extra: c.energyMetaShips,
    image: IMAGES.energy,
    link: LINKS.energy,
  };
  const setCard: ProductCardItem = {
    name: c.setName,
    priceLead: c.setPriceLead,
    priceRest: c.setPriceRest,
    alt: c.setAlt,
    meta: shippingWording,
    extra: c.setMetaShips,
    image: IMAGES.set,
    link: LINKS.set,
  };
  const pdfCard: ProductCardItem = {
    name: c.pdfName,
    priceLead: c.pdfPriceLead,
    alt: c.pdfAlt,
    meta: c.pdfMeta,
    image: IMAGES.pdf,
    link: LINKS.pdf,
  };

  const digitalGroup = (
    <div className="wl-group">
      <h3 className="wl-group-title">{c.digital}</h3>
      <div className="wl-cards wl-cards-single">
        <ProductCard item={pdfCard} cta={c.viewProduct} />
      </div>
    </div>
  );

  const sessionsGroup = (
    <div className="wl-group">
      <h3 className="wl-group-title">{c.sessions}</h3>
      <div className="wl-sessions">
        <p>{c.sessionsNote}</p>
        <div className="wl-sessions-actions">
          <a className="wl-btn wl-btn-outline" href={LINKS.sessions}>
            {c.browseSessions}
          </a>
          <a className="wl-btn wl-btn-outline" href={LINKS.clubs}>
            {c.browseClubs}
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="wl-root" dir={dir} lang={lang}>
      <style dangerouslySetInnerHTML={{ __html: WELCOME_CSS }} />
      <div className="wl-wrap">
        <header className="wl-topbar">
          <div className="wl-brand">
            <span className="wl-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d="M9 6.5 17 12l-8 5.5V6.5Z" fill="currentColor" />
              </svg>
            </span>
            <span>
              <span className="wl-brand-name" style={{ display: "block" }}>
                ILWIR SPORTS
              </span>
              <span className="wl-brand-tag">{c.tagline}</span>
            </span>
          </div>
          <div className="wl-lang" role="group" aria-label={c.switchLabel}>
            <button type="button" onClick={() => switchLang("en")} aria-pressed={lang === "en"}>
              EN
            </button>
            <button type="button" onClick={() => switchLang("ar")} aria-pressed={lang === "ar"}>
              العربية
            </button>
          </div>
        </header>

        <section className="wl-hero">
          <h1 className="wl-h1">
            <span>{c.headLead}</span>{" "}
            <span className="wl-h1-tail">{c.headTail}</span>
          </h1>
          <div style={{ display: "grid", gap: "1.25rem", alignContent: "start" }}>
            <p className="wl-intro">{c.intro}</p>
            <div className="wl-actions">
              <a className="wl-btn wl-btn-primary" href="#wl-sports">
                {c.actionExplore}
              </a>
              <a className="wl-btn wl-btn-outline" href={LINKS.store}>
                {c.actionShop}
              </a>
              <a className="wl-btn wl-btn-outline" href={LINKS.suppliers}>
                {c.actionSupplier}
              </a>
            </div>
          </div>
        </section>

        <section className="wl-picker" aria-labelledby="wl-picker-label">
          <div className="wl-picker-head">
            <label className="wl-picker-label" id="wl-picker-label" htmlFor="wl-country">
              {c.pickerLabel}
            </label>
            <div className="wl-select-wrap">
              <select
                id="wl-country"
                className="wl-select"
                value={country}
                onChange={(event) => setCountry(event.target.value as CountryCode)}
                style={{ paddingInlineEnd: "1rem" }}
              >
                <option value="">{c.selectEmpty}</option>
                {COUNTRIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label[lang]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="wl-picker-body">
            {country === "" ? <p className="wl-prompt">{c.pickerPrompt}</p> : null}

            {country === "my" ? (
              <div className="wl-panel">
                <div className="wl-group">
                  <h3 className="wl-group-title">{c.physicalMy}</h3>
                  <div className="wl-cards">
                    <ProductCard item={energyCard} cta={c.viewProduct} />
                    <ProductCard item={setCard} cta={c.viewProduct} />
                  </div>
                </div>
                {digitalGroup}
                {sessionsGroup}
              </div>
            ) : null}

            {country === "sg" || country === "bn" || country === "th" || country === "id" ? (
              <div className="wl-panel">
                <div className="wl-group">
                  <h3 className="wl-group-title">
                    {c.physicalListed.replace("{country}", countryName)}
                  </h3>
                  <div className="wl-cards">
                    <ProductCard item={energyCard} cta={c.viewProduct} />
                    <ProductCard item={setCard} cta={c.viewProduct} />
                  </div>
                  <p className="wl-meta">{c.international}</p>
                </div>
                {digitalGroup}
                {sessionsGroup}
              </div>
            ) : null}

            {country === "other" ? (
              <div className="wl-panel">
                <div className="wl-notice">
                  <p>{c.otherNotice}</p>
                </div>
                {digitalGroup}
                {sessionsGroup}
                <div className="wl-panel-actions">
                  <a className="wl-btn wl-btn-primary" href="#wl-sports">
                    {c.actionExplore}
                  </a>
                  <a className="wl-btn wl-btn-outline" href={LINKS.suppliers}>
                    {c.actionSupplier}
                  </a>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <section className="wl-section" aria-labelledby="wl-aud-title">
          <h2 className="wl-section-title" id="wl-aud-title">
            {c.audTitle}
          </h2>
          <div className="wl-aud-grid">
            <div className="wl-aud">
              <h3>{c.aud1Title}</h3>
              <p>{c.aud1Body}</p>
            </div>
            <div className="wl-aud">
              <h3>{c.aud2Title}</h3>
              <p>{c.aud2Body}</p>
            </div>
            <div className="wl-aud">
              <h3>{c.aud3Title}</h3>
              <p>{c.aud3Body}</p>
              <a className="wl-btn wl-btn-outline" href={LINKS.suppliers}>
                {c.actionSupplier}
              </a>
            </div>
          </div>
          <p className="wl-aud-foot">{c.audFootnote}</p>
        </section>

        <section className="wl-section" id="wl-sports" aria-labelledby="wl-sports-title">
          <h2 className="wl-section-title" id="wl-sports-title">
            {c.sportsTitle}
          </h2>
          <div className="wl-sport-grid">
            <div className="wl-sport wl-sport-dual">
              <h3 className="wl-sport-name">{c.sportFootballFutsal}</h3>
              <div className="wl-sport-links">
                <a href={LINKS.football}>{c.sportFootball}</a>
                <a href={LINKS.futsal}>{c.sportFutsal}</a>
              </div>
            </div>
            <a className="wl-sport" href={LINKS.badminton}>
              <span className="wl-sport-name">{c.sportBadminton}</span>
              <Arrow />
            </a>
            <a className="wl-sport" href={LINKS.pickleball}>
              <span className="wl-sport-name">{c.sportPickleball}</span>
              <Arrow />
            </a>
            <a className="wl-sport" href={LINKS.padel}>
              <span className="wl-sport-name">{c.sportPadel}</span>
              <Arrow />
            </a>
          </div>
          <div className="wl-link-row">
            <a className="wl-btn wl-btn-outline" href={LINKS.sessions}>
              {c.findSession}
            </a>
            <a className="wl-btn wl-btn-outline" href={LINKS.clubs}>
              {c.findClub}
            </a>
          </div>
        </section>

        <footer className="wl-foot">
          <p>{c.footNote}</p>
          <p>{c.footOperator}</p>
          <p style={{ fontSize: "0.85rem", fontVariantNumeric: "tabular-nums" }}>{c.fresh}</p>
          <p>
            <a href={LINKS.privacy}>{c.privacy}</a> · <a href={LINKS.terms}>{c.terms}</a>
          </p>
        </footer>
      </div>
    </div>
  );
}
