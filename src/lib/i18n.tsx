/**
 * Lightweight i18n for ILWIR.
 *
 * Goals:
 *  - Zero deps (no i18next bloat).
 *  - SSR-safe (no window access at module load).
 *  - Persistent language choice via localStorage.
 *  - RTL handling for Arabic, applied to <html dir>.
 *  - Smart region inference (locale → language suggestion) without GPS.
 *
 * Coverage in this pass: EN (full), MS (Settings + Legal), AR (Settings + Legal).
 * Other locales (id, tr, ur, fr) are scaffolded — keys fall back to EN.
 */
import * as React from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { parseLocale as parseRouteLocale } from "@/lib/locales";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

export const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_STORAGE_KEY = "ilwir.locale";
export const LOCALE_COOKIE_NAME = "ilwir_locale";

const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function readLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  const prefix = `${LOCALE_COOKIE_NAME}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    try {
      return normalizeLocale(decodeURIComponent(trimmed.slice(prefix.length)));
    } catch {
      return normalizeLocale(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export const LOCALE_META: Record<
  Locale,
  { label: string; native: string; dir: "ltr" | "rtl"; flag: string }
> = {
  en: { label: "English", native: "English", dir: "ltr", flag: "🇬🇧" },
  ms: { label: "Malay", native: "Bahasa Melayu", dir: "ltr", flag: "🇲🇾" },
  ar: { label: "Arabic", native: "العربية", dir: "rtl", flag: "🇸🇦" },
  id: { label: "Indonesian", native: "Bahasa Indonesia", dir: "ltr", flag: "🇮🇩" },
  tr: { label: "Turkish", native: "Türkçe", dir: "ltr", flag: "🇹🇷" },
  ur: { label: "Urdu", native: "اردو", dir: "rtl", flag: "🇵🇰" },
  fr: { label: "French", native: "Français", dir: "ltr", flag: "🇫🇷" },
};

// ──────────────────────────────────────────────────────────────────────────────
// Dictionaries — flat keys, dot-namespaced. Missing keys fall back to EN.
// Keep this file modest; deeper screens can register their own namespaces later.
// ──────────────────────────────────────────────────────────────────────────────

type Dict = Record<string, string>;

const en: Dict = {
  "settings.title": "Settings",
  "settings.eyebrow": "Account",
  "settings.signedInAs": "Signed in as",
  "settings.signOut": "Sign out",
  "settings.tagline": "ILWIR · No Ego. Just ILWIR.",

  "nav.home": "Home",
  "nav.sessions": "Sessions",
  "nav.chats": "Chats",
  "nav.clubs": "Clubs",
  "nav.deen": "Deen",
  "nav.store": "Store",
  "nav.profile": "Profile",
  "theme.title": "Appearance",
  "theme.helper": "Choose a layered pearl day mode or the signature matte-black night mode.",
  "theme.night": "Night",
  "theme.nightHint": "matte-black luxury",
  "theme.day": "Day",
  "theme.dayHint": "layered pearl contrast",

  "settings.section.account": "Account",
  "settings.section.sportsIdentity": "Sports Identity",
  "settings.section.barakah": "Barakah Experience",
  "settings.section.privacy": "Privacy & Safety",
  "settings.section.notifications": "Notifications",
  "settings.section.data": "Data & Security",
  "settings.section.support": "Support & Legal",
  "settings.section.appearance": "Appearance",
  "settings.section.language": "Language & Region",

  "settings.row.editProfile": "Edit profile",
  "settings.row.changePassword": "Change password",
  "settings.row.sessions": "Login sessions",
  "settings.row.devices": "Device management",
  "settings.row.biometric": "Biometric login",
  "settings.row.twoFactor": "Two-factor authentication",
  "settings.row.connected": "Connected accounts",

  "settings.row.skill": "Skill levels",
  "settings.row.positions": "Preferred positions",
  "settings.row.foot": "Dominant foot",
  "settings.row.personality": "Sports personality",
  "settings.row.badges": "Club badges",
  "settings.row.achievements": "Achievement history",
  "settings.row.attendance": "Attendance reputation",
  "settings.row.sportsmanship": "Sportsmanship score",

  "settings.row.barakahMode": "Barakah mode",
  "settings.row.islamicReminders": "Islamic reminders",
  "settings.row.quietMode": "Quiet mode",
  "settings.row.prayerAware": "Prayer-aware notifications",
  "settings.row.ramadan": "Ramadan mode",
  "settings.row.friday": "Friday ambience",
  "settings.row.motion": "Motion intensity",
  "settings.row.glow": "Ambient glow",

  "settings.row.blocked": "Blocked users",
  "settings.row.hiddenClubs": "Hidden clubs",
  "settings.row.visibility": "Session visibility",
  "settings.row.online": "Online status",
  "settings.row.invites": "Invite permissions",
  "settings.row.aiModeration": "AI moderation",
  "settings.row.reportHistory": "Report history",
  "settings.row.appeal": "Appeal centre",
  "settings.row.safety": "Safety preferences",

  "settings.row.notifSessions": "Sessions",
  "settings.row.notifSessionEmails": "Session emails from hosts",
  "settings.hint.notifSessionEmails":
    "Operational emails (24h prep, 3h arrival, host briefings). Critical alerts are always delivered.",
  "settings.row.notifClubs": "Clubs",
  "settings.row.notifMessages": "Messages",
  "settings.row.notifMentions": "Mentions",
  "settings.row.notifNearby": "Nearby matches",
  "settings.row.notifSilent": "Prayer-aware silent hours",
  "settings.row.notifDrops": "Store drops",
  "settings.row.notifAch": "Achievement alerts",

  "settings.row.export": "Export my data",
  "settings.row.archive": "Download archive",
  "settings.row.deleteData": "Delete specific data",
  "settings.row.privacyControls": "Privacy controls",
  "settings.row.aiData": "AI data preferences",
  "settings.row.deleteAccount": "Delete account",

  "settings.row.help": "Help centre",
  "settings.row.contact": "Contact support",
  "settings.row.faq": "FAQ",
  "settings.row.guidelines": "Community guidelines",
  "settings.row.privacyPolicy": "Privacy policy",
  "settings.row.terms": "Terms of service",
  "settings.row.deletionGuide": "Account deletion guide",
  "settings.row.reports": "Reports",

  "settings.row.language": "App language",
  "settings.row.region": "Region",
  "settings.row.currency": "Currency",

  "settings.eyebrow.account": "Account",
  "settings.eyebrow.identity": "Identity",
  "settings.eyebrow.experience": "Experience",
  "settings.eyebrow.safety": "Safety",
  "settings.eyebrow.alerts": "Alerts",
  "settings.eyebrow.vault": "Vault",
  "settings.eyebrow.help": "Help",

  "settings.soon": "Coming soon",
  "settings.back": "Back",
  "settings.save": "Save",

  "lang.choose": "Choose language",
  "lang.helper": "Used for app text. Region and currency stay separate.",
  "lang.suggested": "Suggested for you",

  "region.helper":
    "Used for currency, dates, and language suggestions. Never linked to GPS or session discovery.",
  "region.suggested": "Suggested for you",
  "region.applySuggested": "Use this",
  "region.refineFromIp": "Refine from connection",
  "region.refining": "Detecting…",
  "region.current": "Current",
  "region.auto": "auto-detected",
  "region.manual": "manual",

  "consent.title": "Consent vault",
  "consent.subtitle":
    "Review the legal documents you've agreed to. Re-accept when an update is published.",
  "consent.current": "Current",
  "consent.accepted": "Accepted",
  "consent.upToDate": "Up to date",
  "consent.updateAvailable": "Update available",
  "consent.read": "Read",
  "consent.reaccept": "Re-accept",
  "consent.reacceptAll": "Re-accept all updated documents",
  "consent.saving": "Saving…",
  "consent.accepted_toast": "Consent updated",
  "consent.acceptFailed": "Couldn't save — please try again",
};

const ms: Dict = {
  "settings.title": "Tetapan",
  "settings.eyebrow": "Akaun",
  "settings.signedInAs": "Log masuk sebagai",
  "settings.signOut": "Log keluar",
  "settings.tagline": "ILWIR · Tiada Ego. Hanya ILWIR.",

  "nav.home": "Utama",
  "nav.sessions": "Sesi",
  "nav.chats": "Sembang",
  "nav.clubs": "Kelab",
  "nav.deen": "Deen",
  "nav.store": "Kedai",
  "nav.profile": "Profil",
  "theme.title": "Penampilan",
  "theme.helper": "Pilih mod siang mutiara berlapis atau mod malam hitam matte ILWIR.",
  "theme.night": "Malam",
  "theme.nightHint": "hitam matte mewah",
  "theme.day": "Siang",
  "theme.dayHint": "kontras mutiara berlapis",

  "settings.section.account": "Akaun",
  "settings.section.sportsIdentity": "Identiti Sukan",
  "settings.section.barakah": "Pengalaman Barakah",
  "settings.section.privacy": "Privasi & Keselamatan",
  "settings.section.notifications": "Pemberitahuan",
  "settings.section.data": "Data & Keselamatan",
  "settings.section.support": "Sokongan & Undang-Undang",
  "settings.section.appearance": "Rupa",
  "settings.section.language": "Bahasa & Wilayah",

  "settings.row.editProfile": "Sunting profil",
  "settings.row.changePassword": "Tukar kata laluan",
  "settings.row.sessions": "Sesi log masuk",
  "settings.row.devices": "Pengurusan peranti",
  "settings.row.biometric": "Log masuk biometrik",
  "settings.row.twoFactor": "Pengesahan dua faktor",
  "settings.row.connected": "Akaun bersambung",

  "settings.row.skill": "Tahap kemahiran",
  "settings.row.positions": "Posisi pilihan",
  "settings.row.foot": "Kaki dominan",
  "settings.row.personality": "Personaliti sukan",
  "settings.row.badges": "Lencana kelab",
  "settings.row.achievements": "Sejarah pencapaian",
  "settings.row.attendance": "Reputasi kehadiran",
  "settings.row.sportsmanship": "Skor kesukanan",

  "settings.row.barakahMode": "Mod Barakah",
  "settings.row.islamicReminders": "Peringatan Islam",
  "settings.row.quietMode": "Mod senyap",
  "settings.row.prayerAware": "Pemberitahuan sedar solat",
  "settings.row.ramadan": "Mod Ramadan",
  "settings.row.friday": "Suasana Jumaat",
  "settings.row.motion": "Intensiti animasi",
  "settings.row.glow": "Cahaya ambien",

  "settings.row.blocked": "Pengguna disekat",
  "settings.row.hiddenClubs": "Kelab tersembunyi",
  "settings.row.visibility": "Keterlihatan sesi",
  "settings.row.online": "Status dalam talian",
  "settings.row.invites": "Kebenaran jemputan",
  "settings.row.aiModeration": "Moderasi AI",
  "settings.row.reportHistory": "Sejarah laporan",
  "settings.row.appeal": "Pusat rayuan",
  "settings.row.safety": "Pilihan keselamatan",

  "settings.row.notifSessions": "Sesi",
  "settings.row.notifSessionEmails": "E-mel sesi dari hos",
  "settings.hint.notifSessionEmails":
    "E-mel operasi (persiapan 24j, ketibaan 3j, taklimat hos). Amaran kritikal sentiasa dihantar.",
  "settings.row.notifClubs": "Kelab",
  "settings.row.notifMessages": "Mesej",
  "settings.row.notifMentions": "Sebutan",
  "settings.row.notifNearby": "Perlawanan berdekatan",
  "settings.row.notifSilent": "Waktu senyap solat",
  "settings.row.notifDrops": "Pelancaran kedai",
  "settings.row.notifAch": "Amaran pencapaian",

  "settings.row.export": "Eksport data saya",
  "settings.row.archive": "Muat turun arkib",
  "settings.row.deleteData": "Padam data tertentu",
  "settings.row.privacyControls": "Kawalan privasi",
  "settings.row.aiData": "Pilihan data AI",
  "settings.row.deleteAccount": "Padam akaun",

  "settings.row.help": "Pusat bantuan",
  "settings.row.contact": "Hubungi sokongan",
  "settings.row.faq": "Soalan lazim",
  "settings.row.guidelines": "Garis panduan komuniti",
  "settings.row.privacyPolicy": "Dasar privasi",
  "settings.row.terms": "Terma perkhidmatan",
  "settings.row.deletionGuide": "Panduan pemadaman akaun",
  "settings.row.reports": "Laporan",

  "settings.row.language": "Bahasa aplikasi",
  "settings.row.region": "Wilayah",
  "settings.row.currency": "Mata wang",

  "settings.eyebrow.account": "Akaun",
  "settings.eyebrow.identity": "Identiti",
  "settings.eyebrow.experience": "Pengalaman",
  "settings.eyebrow.safety": "Keselamatan",
  "settings.eyebrow.alerts": "Amaran",
  "settings.eyebrow.vault": "Bilik Kebal",
  "settings.eyebrow.help": "Bantuan",

  "settings.soon": "Akan datang",
  "settings.back": "Kembali",
  "settings.save": "Simpan",

  "lang.choose": "Pilih bahasa",
  "lang.helper": "Untuk teks aplikasi. Wilayah dan mata wang berasingan.",
  "lang.suggested": "Disyorkan untuk anda",

  "region.helper":
    "Untuk mata wang, tarikh, dan cadangan bahasa. Tidak dikaitkan dengan GPS atau penemuan sesi.",
  "region.suggested": "Disyorkan untuk anda",
  "region.applySuggested": "Guna ini",
  "region.refineFromIp": "Halusi dari sambungan",
  "region.refining": "Mengesan…",
  "region.current": "Semasa",
  "region.auto": "auto-dikesan",
  "region.manual": "manual",

  "consent.title": "Bilik kebal persetujuan",
  "consent.subtitle":
    "Semak dokumen undang-undang yang telah anda terima. Terima semula apabila kemas kini diterbitkan.",
  "consent.current": "Semasa",
  "consent.accepted": "Diterima",
  "consent.upToDate": "Terkini",
  "consent.updateAvailable": "Kemas kini tersedia",
  "consent.read": "Baca",
  "consent.reaccept": "Terima semula",
  "consent.reacceptAll": "Terima semua dokumen yang dikemas kini",
  "consent.saving": "Menyimpan…",
  "consent.accepted_toast": "Persetujuan dikemas kini",
  "consent.acceptFailed": "Tidak dapat disimpan — sila cuba lagi",
};

const ar: Dict = {
  "settings.title": "الإعدادات",
  "settings.eyebrow": "الحساب",
  "settings.signedInAs": "مسجَّل الدخول باسم",
  "settings.signOut": "تسجيل الخروج",
  "settings.tagline": "ILWIR · لا غرور. فقط ILWIR.",

  "nav.home": "الرئيسية",
  "nav.sessions": "الجلسات",
  "nav.chats": "الدردشات",
  "nav.clubs": "الأندية",
  "nav.deen": "الدين",
  "nav.store": "المتجر",
  "nav.profile": "الملف",
  "theme.title": "المظهر",
  "theme.helper": "اختر الوضع النهاري اللؤلؤي المتدرج أو الوضع الليلي الأسود المطفي.",
  "theme.night": "ليلي",
  "theme.nightHint": "أسود مطفي فاخر",
  "theme.day": "نهاري",
  "theme.dayHint": "تباين لؤلؤي متدرج",

  "settings.section.account": "الحساب",
  "settings.section.sportsIdentity": "الهوية الرياضية",
  "settings.section.barakah": "تجربة البركة",
  "settings.section.privacy": "الخصوصية والسلامة",
  "settings.section.notifications": "الإشعارات",
  "settings.section.data": "البيانات والأمان",
  "settings.section.support": "الدعم والقانون",
  "settings.section.appearance": "المظهر",
  "settings.section.language": "اللغة والمنطقة",

  "settings.row.editProfile": "تعديل الملف الشخصي",
  "settings.row.changePassword": "تغيير كلمة المرور",
  "settings.row.sessions": "جلسات الدخول",
  "settings.row.devices": "إدارة الأجهزة",
  "settings.row.biometric": "الدخول البيومتري",
  "settings.row.twoFactor": "المصادقة الثنائية",
  "settings.row.connected": "الحسابات المرتبطة",

  "settings.row.skill": "مستويات المهارة",
  "settings.row.positions": "المراكز المفضلة",
  "settings.row.foot": "القدم المسيطرة",
  "settings.row.personality": "الشخصية الرياضية",
  "settings.row.badges": "شارات النادي",
  "settings.row.achievements": "سجل الإنجازات",
  "settings.row.attendance": "سمعة الحضور",
  "settings.row.sportsmanship": "درجة الروح الرياضية",

  "settings.row.barakahMode": "وضع البركة",
  "settings.row.islamicReminders": "تذكيرات إسلامية",
  "settings.row.quietMode": "الوضع الهادئ",
  "settings.row.prayerAware": "إشعارات تراعي الصلاة",
  "settings.row.ramadan": "وضع رمضان",
  "settings.row.friday": "أجواء الجمعة",
  "settings.row.motion": "كثافة الحركة",
  "settings.row.glow": "التوهج المحيط",

  "settings.row.blocked": "المستخدمون المحظورون",
  "settings.row.hiddenClubs": "الأندية المخفية",
  "settings.row.visibility": "ظهور الجلسات",
  "settings.row.online": "حالة الاتصال",
  "settings.row.invites": "أذونات الدعوة",
  "settings.row.aiModeration": "إشراف الذكاء الاصطناعي",
  "settings.row.reportHistory": "سجل البلاغات",
  "settings.row.appeal": "مركز الطعون",
  "settings.row.safety": "تفضيلات السلامة",

  "settings.row.notifSessions": "الجلسات",
  "settings.row.notifSessionEmails": "رسائل الجلسات من المضيفين",
  "settings.hint.notifSessionEmails":
    "رسائل تشغيلية (تحضير 24س، وصول 3س، إحاطات المضيف). يتم تسليم التنبيهات الحرجة دائمًا.",
  "settings.row.notifClubs": "الأندية",
  "settings.row.notifMessages": "الرسائل",
  "settings.row.notifMentions": "الإشارات",
  "settings.row.notifNearby": "المباريات القريبة",
  "settings.row.notifSilent": "ساعات صمت الصلاة",
  "settings.row.notifDrops": "إصدارات المتجر",
  "settings.row.notifAch": "تنبيهات الإنجازات",

  "settings.row.export": "تصدير بياناتي",
  "settings.row.archive": "تنزيل الأرشيف",
  "settings.row.deleteData": "حذف بيانات محددة",
  "settings.row.privacyControls": "ضوابط الخصوصية",
  "settings.row.aiData": "تفضيلات بيانات الذكاء الاصطناعي",
  "settings.row.deleteAccount": "حذف الحساب",

  "settings.row.help": "مركز المساعدة",
  "settings.row.contact": "تواصل مع الدعم",
  "settings.row.faq": "الأسئلة الشائعة",
  "settings.row.guidelines": "إرشادات المجتمع",
  "settings.row.privacyPolicy": "سياسة الخصوصية",
  "settings.row.terms": "شروط الخدمة",
  "settings.row.deletionGuide": "دليل حذف الحساب",
  "settings.row.reports": "البلاغات",

  "settings.row.language": "لغة التطبيق",
  "settings.row.region": "المنطقة",
  "settings.row.currency": "العملة",

  "settings.eyebrow.account": "الحساب",
  "settings.eyebrow.identity": "الهوية",
  "settings.eyebrow.experience": "التجربة",
  "settings.eyebrow.safety": "السلامة",
  "settings.eyebrow.alerts": "التنبيهات",
  "settings.eyebrow.vault": "الخزينة",
  "settings.eyebrow.help": "المساعدة",

  "settings.soon": "قريباً",
  "settings.back": "رجوع",
  "settings.save": "حفظ",

  "lang.choose": "اختر اللغة",
  "lang.helper": "تُستخدم لنص التطبيق. المنطقة والعملة منفصلتان.",
  "lang.suggested": "مقترح لك",

  "region.helper": "للعملة والتواريخ واقتراحات اللغة. لا ترتبط بالموقع الجغرافي أو اكتشاف الجلسات.",
  "region.suggested": "مقترح لك",
  "region.applySuggested": "استخدم هذا",
  "region.refineFromIp": "تحسين من الاتصال",
  "region.refining": "جارٍ الكشف…",
  "region.current": "الحالي",
  "region.auto": "مكتشف تلقائياً",
  "region.manual": "يدوي",

  "consent.title": "خزينة الموافقات",
  "consent.subtitle": "راجع المستندات القانونية التي وافقت عليها. أعد القبول عند نشر تحديث.",
  "consent.current": "الحالي",
  "consent.accepted": "مقبول",
  "consent.upToDate": "محدث",
  "consent.updateAvailable": "تحديث متاح",
  "consent.read": "اقرأ",
  "consent.reaccept": "إعادة القبول",
  "consent.reacceptAll": "إعادة قبول جميع المستندات المحدثة",
  "consent.saving": "جارٍ الحفظ…",
  "consent.accepted_toast": "تم تحديث الموافقة",
  "consent.acceptFailed": "تعذّر الحفظ — يرجى المحاولة مرة أخرى",
};

const id: Dict = {
  "nav.home": "Beranda",
  "nav.sessions": "Sesi",
  "nav.chats": "Obrolan",
  "nav.clubs": "Klub",
  "nav.deen": "Deen",
  "nav.store": "Toko",
  "nav.profile": "Profil",
  "theme.title": "Tampilan",
  "theme.helper": "Pilih mode siang mutiara berlapis atau mode malam hitam matte ILWIR.",
  "theme.night": "Malam",
  "theme.nightHint": "hitam matte premium",
  "theme.day": "Siang",
  "theme.dayHint": "kontras mutiara berlapis",
};

const tr: Dict = {
  "nav.home": "Ana Sayfa",
  "nav.sessions": "Seanslar",
  "nav.chats": "Sohbetler",
  "nav.clubs": "Kulüpler",
  "nav.deen": "Din",
  "nav.store": "Mağaza",
  "nav.profile": "Profil",
  "theme.title": "Görünüm",
  "theme.helper": "Katmanlı inci gündüz modunu veya ILWIR mat siyah gece modunu seç.",
  "theme.night": "Gece",
  "theme.nightHint": "mat siyah lüks",
  "theme.day": "Gündüz",
  "theme.dayHint": "katmanlı inci kontrastı",
};

const ur: Dict = {
  "nav.home": "ہوم",
  "nav.sessions": "سیشنز",
  "nav.chats": "چیٹس",
  "nav.clubs": "کلبز",
  "nav.deen": "دین",
  "nav.store": "اسٹور",
  "nav.profile": "پروفائل",
  "theme.title": "ظاہری انداز",
  "theme.helper": "پرت دار پرل ڈے موڈ یا ILWIR میٹ بلیک نائٹ موڈ منتخب کریں۔",
  "theme.night": "رات",
  "theme.nightHint": "میٹ بلیک لگژری",
  "theme.day": "دن",
  "theme.dayHint": "پرت دار پرل کنٹراسٹ",
};

const fr: Dict = {
  "nav.home": "Accueil",
  "nav.sessions": "Sessions",
  "nav.chats": "Messages",
  "nav.clubs": "Clubs",
  "nav.deen": "Foi",
  "nav.store": "Boutique",
  "nav.profile": "Profil",
  "theme.title": "Apparence",
  "theme.helper":
    "Choisissez le mode jour perle à plusieurs niveaux ou le mode nuit noir mat ILWIR.",
  "theme.night": "Nuit",
  "theme.nightHint": "luxe noir mat",
  "theme.day": "Jour",
  "theme.dayHint": "contraste perle structuré",
};

const BASE_DICTIONARIES: Record<Locale, Dict> = { en, ms, ar, id, tr, ur, fr };
const DICTS = LOCALES.reduce<Record<Locale, Dict>>(
  (all, locale) => {
    all[locale] = { ...BASE_DICTIONARIES[locale], ...DOMAIN_DICTIONARIES[locale] };
    return all;
  },
  {} as Record<Locale, Dict>,
);

// ──────────────────────────────────────────────────────────────────────────────
// Store
// ──────────────────────────────────────────────────────────────────────────────

interface State {
  locale: Locale;
  setLocale: (l: Locale) => void;
}

export const useLocaleStore = create<State>()(
  persist(
    (set) => ({
      locale: readLocaleCookie() ?? "en",
      setLocale: (locale) => {
        persistLocaleCookie(locale);
        applyLocaleDocumentAttributes(locale);
        set({ locale });
      },
    }),
    { name: LOCALE_STORAGE_KEY, skipHydration: true },
  ),
);

export function normalizeLocale(value: unknown): Locale | null {
  return typeof value === "string" && LOCALES.includes(value as Locale) ? (value as Locale) : null;
}

export function parsePersistedLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: { locale?: unknown }; locale?: unknown };
    return normalizeLocale(parsed?.state?.locale) ?? normalizeLocale(parsed?.locale);
  } catch {
    return normalizeLocale(raw);
  }
}

export function getLocaleDocumentAttributes(locale: Locale): { lang: Locale; dir: "ltr" | "rtl" } {
  return { lang: locale, dir: LOCALE_META[locale].dir };
}

export function persistLocaleCookie(locale: Locale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function applyLocaleDocumentAttributes(locale: Locale) {
  if (typeof document === "undefined") return;
  const attributes = getLocaleDocumentAttributes(locale);
  document.documentElement.setAttribute("lang", attributes.lang);
  document.documentElement.setAttribute("dir", attributes.dir);
}

/**
 * Pure: infer a preferred locale from device hints. Decoupled from GPS.
 * Falls back to "en".
 */
export function inferLocale(opts?: { navigatorLanguage?: string }): Locale {
  const raw =
    opts?.navigatorLanguage ?? (typeof navigator !== "undefined" ? navigator.language : undefined);
  if (!raw) return "en";
  const lang = raw.toLowerCase().split("-")[0];
  switch (lang) {
    case "ms":
    case "id":
    case "tr":
    case "ur":
    case "fr":
    case "ar":
    case "en":
      return lang as Locale;
    default:
      return "en";
  }
}

export function translationCoverage(locale: Locale) {
  const required = Object.keys(DICTS.en);
  const dictionary = DICTS[locale];
  return {
    required: required.length,
    missing: required.filter((key) => !dictionary[key]?.trim()),
    identicalToEnglish:
      locale === "en"
        ? []
        : required.filter((key) => dictionary[key]?.trim() && dictionary[key] === DICTS.en[key]),
  };
}

export function translate(
  locale: Locale,
  key: string,
  values?: Record<string, string | number>,
): string {
  const localized = DICTS[locale]?.[key];
  const fallback = DICTS.en[key];
  let result = localized ?? fallback ?? key;
  if (import.meta.env.DEV && locale !== "en" && !localized) result = `⟦${key}⟧`;
  if (!values) return result;
  return result.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match,
  );
}

/**
 * React hook + provider effect: applies <html lang> + <html dir>.
 * Use anywhere; mount once at the root.
 */
export function useI18n() {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);

  const t = React.useCallback(
    (key: string, values?: Record<string, string | number>) => translate(locale, key, values),
    [locale],
  );
  const dir = LOCALE_META[locale].dir;

  return { locale, setLocale, t, dir };
}

/**
 * Side-effect provider: mount once near the root so <html lang/dir> tracks
 * the chosen locale. SSR-safe (no-op on server).
 */
export function I18nDirEffect() {
  const { locale, dir } = useI18n();
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const routeLocale = parseRouteLocale(window.location.pathname.split("/").filter(Boolean)[0]);
    if (routeLocale) {
      document.documentElement.setAttribute("lang", routeLocale.code);
      document.documentElement.setAttribute("dir", routeLocale.dir);
      return;
    }
    persistLocaleCookie(locale);
    applyLocaleDocumentAttributes(locale);
  }, [locale, dir]);
  return null;
}
