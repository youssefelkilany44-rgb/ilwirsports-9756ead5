import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { submitSupplierApplication } from "@/lib/supplier-application.functions";

export const Route = createFileRoute("/suppliers")({
  head: () => ({
    meta: [
      { title: "Become an ILWIR Sports Supplier — ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Sell your sports products through ILWIR SPORTS. Send a supplier enquiry: no payment and no commitment.",
      },
      { property: "og:title", content: "Become an ILWIR Sports Supplier — ILWIR SPORTS" },
      { property: "og:url", content: "https://ilwirsports.app/suppliers" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/suppliers" }],
  }),
  component: SuppliersPage,
});

type Lang = "en" | "ar";

interface Bi {
  en: string;
  ar: string;
}

interface FieldSpec {
  name: string;
  group: number;
  type: "text" | "email" | "tel" | "url" | "number" | "textarea";
  required: boolean;
  maxlength: number;
  rows?: number;
  wide?: boolean;
  ltr?: boolean;
  label: Bi;
  help?: Bi;
  placeholder?: Bi;
  unit?: Bi;
}

const FIELDS: FieldSpec[] = [
  { name: "company_name", group: 0, type: "text", required: true, maxlength: 160, label: { en: "Company name", ar: "اسم الشركة" } },
  { name: "contact_person", group: 0, type: "text", required: true, maxlength: 160, label: { en: "Contact person", ar: "اسم المسؤول" } },
  { name: "email", group: 0, type: "email", required: true, maxlength: 254, ltr: true, label: { en: "Email", ar: "البريد الإلكتروني" }, placeholder: { en: "name@company.com", ar: "name@company.com" } },
  { name: "phone", group: 0, type: "tel", required: true, maxlength: 60, ltr: true, label: { en: "Phone / WhatsApp", ar: "الهاتف / واتساب" }, help: { en: "Include your country code.", ar: "مع رمز الدولة." }, placeholder: { en: "+60 12 345 6789", ar: "+60 12 345 6789" } },
  { name: "website", group: 0, type: "url", required: false, maxlength: 400, ltr: true, label: { en: "Website or catalogue link", ar: "الموقع الإلكتروني أو رابط الكتالوج" }, help: { en: "Optional — if you have one.", ar: "اختياري — إن وُجد." } },
  { name: "country_city", group: 0, type: "text", required: true, maxlength: 160, label: { en: "Country / city of the company", ar: "دولة ومدينة الشركة" }, placeholder: { en: "Kuala Lumpur, Malaysia", ar: "كوالالمبور، ماليزيا" } },
  { name: "authorised_brands", group: 1, type: "textarea", required: true, maxlength: 1000, rows: 3, wide: true, label: { en: "Authorised brands", ar: "العلامات التجارية المصرّح بها" }, help: { en: "Brands you are officially authorised to sell; write 'own brand' if applicable.", ar: "العلامات التي لديك تصريح رسمي ببيعها؛ اكتب «علامتنا» إن كنت تبيع علامتك." }, placeholder: { en: "Brand names, or 'own brand'", ar: "علامتنا، العلامة أ، العلامة ب" } },
  { name: "product_catalogue", group: 1, type: "textarea", required: true, maxlength: 1500, rows: 4, wide: true, label: { en: "Product catalogue", ar: "كتالوج المنتجات" }, help: { en: "Sports, categories, sample products, number of SKUs.", ar: "الرياضات، الفئات، منتجات كاملة، عدد المنتجات." }, placeholder: { en: "Sports, categories, sample products, SKUs", ar: "كرة القدم وكرة السلة — 120 منتجًا" } },
  { name: "stock_location", group: 2, type: "text", required: true, maxlength: 160, label: { en: "Stock location", ar: "موقع المخزون" }, help: { en: "City, country.", ar: "المدينة، الدولة." }, placeholder: { en: "Shah Alam, Malaysia", ar: "شاه علم، ماليزيا" } },
  { name: "shipping_destinations", group: 2, type: "textarea", required: true, maxlength: 500, rows: 3, label: { en: "Shipping destinations", ar: "وجهات الشحن" }, help: { en: "Countries you can ship to directly.", ar: "الدول التي يمكنك الشحن إليها مباشرة." }, placeholder: { en: "Malaysia, Singapore, Brunei", ar: "ماليزيا، سنغافورة، بروناي" } },
  { name: "dispatch_time", group: 2, type: "number", required: true, maxlength: 3, label: { en: "Dispatch time", ar: "مدة الإرسال" }, help: { en: "Business days from order to dispatch.", ar: "أيام العمل من الطلب حتى الإرسال." }, placeholder: { en: "2", ar: "2" }, unit: { en: "business days", ar: "يوم عمل" } },
  { name: "returns_address", group: 2, type: "textarea", required: true, maxlength: 600, rows: 3, label: { en: "Returns address", ar: "عنوان المرتجعات" }, help: { en: "Full address.", ar: "العنوان الكامل." } },
  { name: "proposed_prices", group: 3, type: "textarea", required: true, maxlength: 1500, rows: 4, wide: true, label: { en: "Proposed prices", ar: "الأسعار المقترحة" }, help: { en: "Product, your price, currency — or a link to your price list.", ar: "المنتج، سعرك، العملة — أو رابط قائمة الأسعار." }, placeholder: { en: "Product — your price — currency", ar: "مثال: كرة المباراة — 89 رينغيت — MYR" } },
  { name: "minimum_order", group: 3, type: "text", required: true, maxlength: 300, label: { en: "Minimum order", ar: "الحد الأدنى للطلب" }, help: { en: "Minimum quantity or order value.", ar: "أقل كمية أو قيمة للطلب." } },
  { name: "shipping_cost", group: 3, type: "textarea", required: true, maxlength: 800, rows: 3, label: { en: "Shipping cost", ar: "تكلفة الشحن" }, help: { en: "Who pays and the rates.", ar: "من يدفع وما هي الأسعار." } },
  { name: "returns_damaged_goods_policy", group: 3, type: "textarea", required: true, maxlength: 1000, rows: 3, label: { en: "Returns and damaged-goods policy", ar: "سياسة المرتجعات والمنتجات التالفة" } },
  { name: "stock_update_method", group: 3, type: "textarea", required: true, maxlength: 800, rows: 3, label: { en: "How stock is updated", ar: "كيف يُحدَّث المخزون" }, help: { en: "Method and how often.", ar: "الطريقة وعدد المرات." } },
  { name: "notes", group: 3, type: "textarea", required: false, maxlength: 2000, rows: 3, wide: true, label: { en: "Notes", ar: "ملاحظات" }, help: { en: "Optional — anything else we should know.", ar: "اختياري — أي شيء آخر ينبغي أن نعرفه." } },
];

const EMAIL_PATTERN = /^[^@ ]+@[^@. ]+([.][^@. ]{2,})+$/;

const SECTIONS: Record<Lang, string[]> = {
  en: ["Company & contact", "Brands & catalogue", "Stock & shipping", "Pricing & notes"],
  ar: ["الشركة والتواصل", "العلامات والكتالوج", "المخزون والشحن", "الأسعار والملاحظات"],
};

const COPY: Record<Lang, Record<string, string>> = {
  en: {
    tagline: "Play. Connect. Shop.",
    switchLabel: "Language",
    titlePrefix: "Become an ",
    titleBrand: "ILWIR Sports",
    titleSuffix: " Supplier",
    subtitlePrefix: "Sell your sports products through ",
    subtitleBrand: "ILWIR SPORTS",
    subtitleSuffix: ".",
    modelTitle: "Proposed partnership model (pending payment-provider approval)",
    modelBody:
      "Customers would pay ILWIR Sports for their order. Approved suppliers would ship the order directly to the customer. ILWIR Sports would keep an agreed commission from each sale.",
    modelNote:
      "This model is proposed and is not active until payment-gateway arrangements are confirmed. Submitting this form is an enquiry only: there is no payment and no commitment. We review every application and contact you if we can move forward.",
    reviewNote:
      "Applying does not mean automatic acceptance or product publishing. Every application is reviewed, and ILWIR Sports contacts you with the agreed terms if your application is approved.",
    territoriesNote:
      "The ILWIR Sports store currently lists delivery to Malaysia, Singapore, Brunei, Thailand and Indonesia. Suppliers worldwide may apply.",
    formLabel: "Supplier application form",
    requiredHint: "All fields are required unless marked optional.",
    optionalTag: "Optional",
    consent:
      "By submitting you agree that ILWIR Sports may contact you about this application. Nothing here is a purchase order or a contract.",
    privacyLead: "Personal data you submit is handled under the ILWIR SPORTS ",
    privacyLink: "Privacy Policy",
    privacyTail: ".",
    imageConsent:
      "I consent to ILWIR Sports using my company's product images and descriptions in its store and marketing materials when the catalogue is approved.",
    submit: "Apply to Become a Supplier",
    sending: "Sending…",
    retry: "Try again",
    summary: "Please check the highlighted fields.",
    generic: "We couldn't send your application. Please check your connection and try again.",
    required: "This field is required.",
    email: "Enter a valid email address.",
    dispatch: "Enter the number of business days as a whole number from 1 to 365.",
    tooLong: "This answer is too long.",
    consentError: "Tick the consent box to confirm image use before applying.",
    confirmTitle: "Thank you. Your supplier application has been received.",
    confirmBody:
      "This is only an enquiry: no payment and no commitment. The ILWIR Sports team will review it and contact you.",
    again: "Submit another application",
    versionLine: "Page version 5 · Updated 26 December 2026",
  },
  ar: {
    tagline: "Play. Connect. Shop.",
    switchLabel: "اللغة",
    titlePrefix: "كن مورّدًا لـ ",
    titleBrand: "ILWIR SPORTS",
    titleSuffix: "",
    subtitlePrefix: "بِع منتجاتك الرياضية عبر ",
    subtitleBrand: "ILWIR SPORTS",
    subtitleSuffix: ".",
    modelTitle: "نموذج الشراكة المقترح (بانتظار موافقة مزوّد الدفع)",
    modelBody:
      "يدفع العميل ثمن طلبه إلى ILWIR SPORTS. المورّد المعتمد يشحن الطلب مباشرة إلى العميل. تحتفظ ILWIR SPORTS بعمولة متفق عليها من كل عملية بيع.",
    modelNote:
      "هذا النموذج مقترح وغير مفعّل إلى أن تُستكمل ترتيبات بوابة الدفع. إرسال هذا النموذج طلب تعرّف فقط: لا يوجد أي دفع ولا أي التزام. نراجع كل طلب ونتواصل معك إذا كان من الممكن المتابعة.",
    reviewNote:
      "التقديم لا يعني القبول التلقائي أو نشر المنتجات. نراجع كل طلب ونتواصل معك بالشروط المتفق عليها إذا تمت الموافقة على طلبك.",
    territoriesNote:
      "يشمل متجر ILWIR SPORTS حاليًا التوصيل إلى ماليزيا وسنغافورة وبروناي وتايلاند وإندونيسيا. يمكن للمورّدين من جميع أنحاء العالم التقديم.",
    formLabel: "نموذج طلب المورّد",
    requiredHint: "جميع الحقول مطلوبة ما لم يُذكر أنها اختيارية.",
    optionalTag: "اختياري",
    consent:
      "بإرسالك النموذج توافق على أن تتواصل معك ILWIR SPORTS بخصوص هذا الطلب. لا يُعد هذا أمر شراء ولا عقدًا.",
    privacyLead: "تُعالَج بياناتك الشخصية وفق ",
    privacyLink: "سياسة الخصوصية",
    privacyTail: " الخاصة بـ ILWIR SPORTS.",
    imageConsent:
      "أوافق على أن تستخدم ILWIR SPORTS صور منتجات شركتي وأوصافها في متجرها وموادها التسويقية عند اعتماد الكتالوج.",
    submit: "قدّم طلبًا لتصبح مورّدًا",
    sending: "جارٍ الإرسال…",
    retry: "حاول مرة أخرى",
    summary: "يرجى مراجعة الحقول المحددة.",
    generic: "تعذّر إرسال طلبك. تحقق من الاتصال وحاول مرة أخرى.",
    required: "هذا الحقل مطلوب.",
    email: "أدخل بريدًا إلكترونيًا صحيحًا.",
    dispatch: "أدخل عدد أيام العمل كرقم صحيح من 1 إلى 365.",
    tooLong: "هذه الإجابة طويلة جدًا.",
    consentError: "يرجى تحديد مربع الموافقة على استخدام الصور قبل الإرسال.",
    confirmTitle: "شكرًا لك. تم استلام طلب المورّد.",
    confirmBody:
      "هذا طلب تعرّف فقط: لا دفع ولا التزام. ستراجع ILWIR SPORTS الطلب وسيتواصل معك الفريق.",
    again: "أرسل طلبًا آخر",
    versionLine: "إصدار الصفحة 5 · آخر تحديث 26 ديسمبر 2026",
  },
};

const SUPPLIERS_CSS = `
.sp-root { background: #fafbf8; color: #17251f; min-height: 100dvh; font-family: Inter, "IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
.sp-wrap { max-width: 72rem; margin: 0 auto; padding: 1.25rem 1.1rem 2.5rem; display: grid; gap: 2rem; }
.sp-masthead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem 1rem; padding-bottom: 1.1rem; border-bottom: 1px solid rgba(23,37,31,0.12); }
.sp-brand { display: inline-flex; align-items: center; gap: 0.7rem; color: inherit; text-decoration: none; }
.sp-mark { width: 2.45rem; height: 2.45rem; flex: none; }
.sp-wordmark { font-weight: 800; font-size: 1.1rem; line-height: 1; }
.sp-wordmark span { color: #006b48; }
.sp-tagline { font-size: 0.7rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: #55635c; }
.sp-lang { display: inline-flex; align-items: center; gap: 0.15rem; padding: 0.25rem; background: #ffffff; border: 1px solid rgba(23,37,31,0.12); border-radius: 999px; }
.sp-lang button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 48px; padding: 0 0.8rem; border: 0; border-radius: 999px; background: transparent; color: #17251f; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
.sp-lang button[aria-pressed="true"] { background: #00875a; color: #ffffff; }
.sp-hero { display: flex; flex-direction: column; gap: 0.85rem; max-width: 46rem; }
.sp-hero::before { content: ""; display: block; width: 3.25rem; height: 3px; border-radius: 999px; background: #c7a34b; margin-bottom: 0.3rem; }
.sp-h1 { margin: 0; font-size: clamp(2rem, 5.4vw, 3.35rem); font-weight: 800; line-height: 1.08; letter-spacing: -0.03em; }
.sp-brand-inline { font-weight: 800; color: #006b48; }
.sp-lede { margin: 0; max-width: 40rem; font-size: clamp(1.02rem, 2vw, 1.22rem); font-weight: 500; line-height: 1.55; color: #55635c; }
.sp-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(1.5rem, 3vw, 2.25rem); align-items: start; }
.sp-intro { display: flex; flex-direction: column; gap: 1.25rem; }
.sp-model { display: flex; flex-direction: column; gap: 0.8rem; padding: 1.55rem 1.35rem 1.4rem; background: #eaf4ef; border: 1px solid rgba(0,135,90,0.24); border-radius: 1.25rem; border-top: 3px solid #c7a34b; }
.sp-model h2 { margin: 0; font-size: 1.06rem; font-weight: 700; line-height: 1.4; }
.sp-model p { margin: 0; font-size: 0.96rem; line-height: 1.62; color: #22332b; }
.sp-review { margin: 0; padding: 0.95rem 1.05rem; border: 1px solid rgba(0,135,90,0.24); border-radius: 0.9rem; background: #ffffff; font-size: 0.92rem; font-weight: 500; line-height: 1.58; color: #22332b; }
.sp-note { display: flex; gap: 0.65rem; margin: 0; font-size: 0.9rem; line-height: 1.55; color: #55635c; }
.sp-note::before { content: ""; flex: none; width: 0.5rem; height: 0.5rem; margin-top: 0.48rem; border-radius: 999px; background: #c7a34b; }
.sp-sheet { padding: clamp(1.25rem, 2.6vw, 2.25rem); background: #ffffff; border: 1px solid rgba(23,37,31,0.12); border-radius: 1.5rem; box-shadow: 0 1px 2px rgba(23,37,31,0.04), 0 28px 56px -38px rgba(23,37,31,0.32); }
.sp-form-intro { margin: 0 0 1.35rem; font-size: 0.88rem; color: #55635c; }
.sp-group { min-width: 0; margin: 0 0 1.6rem; padding: 0; border: 0; }
.sp-group + .sp-group { padding-top: 1.5rem; border-top: 1px solid rgba(23,37,31,0.12); }
.sp-group-title { display: flex; align-items: center; gap: 0.6rem; width: 100%; margin-bottom: 1rem; padding: 0; font-size: 1.02rem; font-weight: 700; line-height: 1.3; color: #17251f; }
.sp-group-title::before { content: ""; flex: none; width: 1.1rem; height: 2px; border-radius: 999px; background: #c7a34b; }
.sp-fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.05rem 1.15rem; }
.sp-field { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
.sp-field label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.45rem; font-size: 0.9rem; font-weight: 600; line-height: 1.45; color: #17251f; }
.sp-tag { padding: 0.12rem 0.5rem; border-radius: 999px; background: #eaf4ef; color: #006b48; font-size: 0.72rem; font-weight: 600; }
.sp-field input, .sp-field textarea { width: 100%; min-height: 48px; padding: 0.72rem 0.85rem; font-family: inherit; font-size: 1rem; line-height: 1.5; color: #17251f; background: #ffffff; border: 1px solid rgba(23,37,31,0.28); border-radius: 0.78rem; }
.sp-field textarea { resize: vertical; }
.sp-field input:focus-visible, .sp-field textarea:focus-visible { outline: none; border-color: #00875a; box-shadow: 0 0 0 3px rgba(0,135,90,0.2); }
.sp-help { margin: 0; font-size: 0.83rem; line-height: 1.45; color: #55635c; }
.sp-error { margin: 0; font-size: 0.83rem; font-weight: 600; line-height: 1.45; color: #8f2231; }
.sp-has-error input, .sp-has-error textarea { border-color: #8f2231; background: #fdf4f3; }
.sp-alert { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 0.9rem; margin: 0 0 1rem; padding: 0.85rem 1rem; border: 1px solid rgba(163,41,59,0.34); border-radius: 0.85rem; background: #fdf4f3; color: #8f2231; font-size: 0.9rem; font-weight: 600; line-height: 1.5; }
.sp-retry { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0.4rem 1rem; border: 1px solid #8f2231; border-radius: 0.65rem; background: #ffffff; color: #8f2231; font-size: 0.88rem; font-weight: 600; cursor: pointer; }
.sp-consent { margin: 0 0 1.15rem; padding: 0.95rem 1.05rem; border: 1px solid rgba(0,135,90,0.24); border-radius: 0.9rem; background: #eaf4ef; font-size: 0.88rem; line-height: 1.55; color: #22332b; }
.sp-privacy { margin: 0 0 1.15rem; font-size: 0.86rem; line-height: 1.55; color: #55635c; }
.sp-privacy a { color: #006b48; font-weight: 600; text-decoration: underline; }
.sp-check > label { display: flex; flex-wrap: nowrap; align-items: flex-start; gap: 0.75rem; font-size: 0.9rem; font-weight: 500; line-height: 1.55; color: #22332b; cursor: pointer; }
.sp-check input[type="checkbox"] { flex: none; width: 1.35rem; height: 1.35rem; min-height: 0; margin: 0.18rem 0 0; accent-color: #00875a; }
.sp-submit { display: inline-flex; align-items: center; justify-content: center; width: 100%; min-height: 3.25rem; padding: 0.9rem 1.5rem; border: 0; border-radius: 0.9rem; background: #00875a; color: #ffffff; font-size: 1.04rem; font-weight: 700; cursor: pointer; }
.sp-submit:disabled { cursor: progress; opacity: 0.72; }
.sp-receipt { display: flex; flex-direction: column; align-items: flex-start; gap: 1rem; padding: 0.35rem 0; }
.sp-receipt h2 { margin: 0; font-size: clamp(1.35rem, 3.4vw, 1.85rem); font-weight: 800; line-height: 1.25; }
.sp-receipt p { margin: 0; max-width: 46ch; font-size: 1.02rem; line-height: 1.6; color: #22332b; }
.sp-again { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 0.6rem 1.15rem; border: 1px solid rgba(0,135,90,0.24); border-radius: 0.8rem; background: #ffffff; color: #006b48; font-size: 0.95rem; font-weight: 600; cursor: pointer; }
.sp-version { margin: 0; font-size: 0.85rem; line-height: 1.55; color: #55635c; }
@media (min-width: 36rem) {
  .sp-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sp-wide { grid-column: 1 / -1; }
  .sp-submit { width: auto; min-width: 18rem; }
}
@media (min-width: 64rem) {
  .sp-layout { grid-template-columns: minmax(0, 22rem) minmax(0, 1fr); gap: 3rem; }
  .sp-intro { position: sticky; top: 2.5rem; }
}
`;

type FormValues = Record<string, string>;
type ErrorMap = Record<string, string>;

function SuppliersPage() {
  const [lang, setLang] = useState<Lang>("en");
  const [values, setValues] = useState<FormValues>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<ErrorMap>({});
  const [alertText, setAlertText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submitFn = useServerFn(submitSupplierApplication);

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
  const dir = lang === "ar" ? "rtl" : "ltr";

  const sections = SECTIONS[lang];
  const grouped = useMemo(
    () =>
      sections.map((title, index) => ({
        title,
        fields: FIELDS.filter((field) => field.group === index),
      })),
    [sections],
  );

  const validate = (): ErrorMap => {
    const next: ErrorMap = {};
    for (const field of FIELDS) {
      const raw = (values[field.name] ?? "").trim();
      if (field.required && raw === "") {
        next[field.name] = c.required;
        continue;
      }
      if (!field.required && raw === "") continue;
      if (raw.length > field.maxlength) {
        next[field.name] = c.tooLong;
        continue;
      }
      if (field.type === "email" && !EMAIL_PATTERN.test(raw)) {
        next[field.name] = c.email;
        continue;
      }
      if (field.type === "number") {
        const days = Number(raw);
        if (!Number.isInteger(days) || days < 1 || days > 365) next[field.name] = c.dispatch;
      }
    }
    if (!consent) next.image_use_consent = c.consentError;
    return next;
  };

  const send = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setAlertText(c.summary);
      return;
    }
    setAlertText("");
    setBusy(true);
    try {
      const result = await submitFn({
        data: {
          language: lang,
          company_name: (values.company_name ?? "").trim(),
          contact_person: (values.contact_person ?? "").trim(),
          email: (values.email ?? "").trim(),
          phone: (values.phone ?? "").trim(),
          website: (values.website ?? "").trim(),
          country_city: (values.country_city ?? "").trim(),
          authorised_brands: (values.authorised_brands ?? "").trim(),
          product_catalogue: (values.product_catalogue ?? "").trim(),
          stock_location: (values.stock_location ?? "").trim(),
          shipping_destinations: (values.shipping_destinations ?? "").trim(),
          dispatch_time: Number((values.dispatch_time ?? "").trim()),
          returns_address: (values.returns_address ?? "").trim(),
          proposed_prices: (values.proposed_prices ?? "").trim(),
          minimum_order: (values.minimum_order ?? "").trim(),
          shipping_cost: (values.shipping_cost ?? "").trim(),
          returns_damaged_goods_policy: (values.returns_damaged_goods_policy ?? "").trim(),
          stock_update_method: (values.stock_update_method ?? "").trim(),
          notes: (values.notes ?? "").trim(),
          image_use_consent: true as const,
        },
      });
      if (result && result.ok) {
        setSent(true);
        setValues({});
        setConsent(false);
        setErrors({});
      } else {
        setAlertText(c.generic);
      }
    } catch {
      setAlertText(c.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sp-root" dir={dir} lang={lang}>
      <style dangerouslySetInnerHTML={{ __html: SUPPLIERS_CSS }} />
      <div className="sp-wrap">
        <header className="sp-masthead">
          <a className="sp-brand" href="/" aria-label="ILWIR SPORTS">
            <svg className="sp-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
              <rect width="32" height="32" rx="9" fill="#00875a" />
              <path
                d="M10.5 9 L18 16 L10.5 23"
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="22.5" cy="16" r="2.6" fill="#c7a34b" />
            </svg>
            <span>
              <span className="sp-wordmark" style={{ display: "block" }}>
                ILWIR <span>SPORTS</span>
              </span>
              <span className="sp-tagline">{c.tagline}</span>
            </span>
          </a>
          <div className="sp-lang" role="group" aria-label={c.switchLabel}>
            <button type="button" onClick={() => switchLang("en")} aria-pressed={lang === "en"}>
              EN
            </button>
            <button type="button" onClick={() => switchLang("ar")} aria-pressed={lang === "ar"}>
              العربية
            </button>
          </div>
        </header>

        <section className="sp-hero">
          <h1 className="sp-h1">
            {c.titlePrefix}
            <span className="sp-brand-inline" dir={lang === "ar" ? "ltr" : undefined}>
              {c.titleBrand}
            </span>
            {c.titleSuffix}
          </h1>
          <p className="sp-lede">
            {c.subtitlePrefix}
            <span className="sp-brand-inline" dir={lang === "ar" ? "ltr" : undefined}>
              {c.subtitleBrand}
            </span>
            {c.subtitleSuffix}
          </p>
        </section>

        <div className="sp-layout">
          <aside className="sp-intro">
            <section className="sp-model">
              <h2>{c.modelTitle}</h2>
              <p>{c.modelBody}</p>
              <p>{c.modelNote}</p>
            </section>
            <p className="sp-review">{c.reviewNote}</p>
            <p className="sp-note">{c.territoriesNote}</p>
          </aside>

          <section className="sp-sheet" aria-label={c.formLabel}>
            {sent ? (
              <div className="sp-receipt" id="receipt">
                <h2>{c.confirmTitle}</h2>
                <p>{c.confirmBody}</p>
                <button
                  type="button"
                  className="sp-again"
                  onClick={() => {
                    setSent(false);
                    setAlertText("");
                  }}
                >
                  {c.again}
                </button>
              </div>
            ) : (
              <form
                id="apply-form"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <p className="sp-form-intro">{c.requiredHint}</p>
                {grouped.map((group) => (
                  <fieldset className="sp-group" key={group.title}>
                    <legend className="sp-group-title">{group.title}</legend>
                    <div className="sp-fields">
                      {group.fields.map((field) => {
                        const id = `sp-${field.name}`;
                        const error = errors[field.name];
                        const label = field.label[lang];
                        const help = field.help?.[lang];
                        const placeholder = field.placeholder?.[lang];
                        const unit = field.unit?.[lang];
                        return (
                          <div
                            className={`sp-field${field.wide ? " sp-wide" : ""}${
                              error ? " sp-has-error" : ""
                            }`}
                            key={field.name}
                          >
                            <label htmlFor={id}>
                              <span>
                                {label}
                                {unit ? ` (${unit})` : ""}
                              </span>
                              {field.required ? null : <span className="sp-tag">{c.optionalTag}</span>}
                            </label>
                            {field.type === "textarea" ? (
                              <textarea
                                id={id}
                                name={field.name}
                                rows={field.rows ?? 3}
                                maxLength={field.maxlength}
                                dir={lang === "ar" ? "rtl" : "ltr"}
                                value={values[field.name] ?? ""}
                                placeholder={placeholder}
                                onChange={(event) =>
                                  setValues((prev) => ({ ...prev, [field.name]: event.target.value }))
                                }
                              />
                            ) : (
                              <input
                                id={id}
                                name={field.name}
                                type={field.type === "number" ? "number" : field.type === "url" ? "url" : field.type}
                                inputMode={field.type === "number" ? "numeric" : undefined}
                                min={field.type === "number" ? 1 : undefined}
                                max={field.type === "number" ? 365 : undefined}
                                maxLength={field.type === "number" ? undefined : field.maxlength}
                                dir={field.ltr ? "ltr" : lang === "ar" ? "rtl" : "ltr"}
                                value={values[field.name] ?? ""}
                                placeholder={placeholder}
                                onChange={(event) =>
                                  setValues((prev) => ({ ...prev, [field.name]: event.target.value }))
                                }
                              />
                            )}
                            {help ? <p className="sp-help">{help}</p> : null}
                            {error ? <p className="sp-error">{error}</p> : null}
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}

                {alertText ? (
                  <div className="sp-alert" role="alert">
                    <span>{alertText}</span>
                    <button type="button" className="sp-retry" onClick={() => void send()}>
                      {c.retry}
                    </button>
                  </div>
                ) : null}

                <p className="sp-consent">{c.consent}</p>
                <p className="sp-privacy">
                  {c.privacyLead}
                  <a href="/privacy">{c.privacyLink}</a>
                  {c.privacyTail}
                </p>

                <div className={`sp-field sp-check${errors.image_use_consent ? " sp-has-error" : ""}`}>
                  <label htmlFor="sp-image_use_consent">
                    <input
                      id="sp-image_use_consent"
                      name="image_use_consent"
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>{c.imageConsent}</span>
                  </label>
                  {errors.image_use_consent ? (
                    <p className="sp-error">{errors.image_use_consent}</p>
                  ) : null}
                </div>

                <div>
                  <button type="submit" className="sp-submit" disabled={busy}>
                    {busy ? c.sending : c.submit}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>

        <p className="sp-version">{c.versionLine}</p>
      </div>
    </div>
  );
}
