/**
 * Ask ILWIR walkthrough guide dictionary with per-locale strings.
 *
 * Fallback rule: getGuide(id, locale) → locale strings if present,
 * else English, else `null` for unknown ids.
 */
import type { Locale } from "@/lib/i18n";

export type WalkthroughId =
  | "create_session"
  | "join_session"
  | "check_in_qr"
  | "update_profile"
  | "find_mosque"
  | "sessions"
  | "profile"
  | "deen"
  | "store";

export const WALKTHROUGH_IDS: readonly WalkthroughId[] = [
  "create_session",
  "join_session",
  "check_in_qr",
  "update_profile",
  "find_mosque",
  "sessions",
  "profile",
  "deen",
  "store",
];

export type Guide = {
  title: string;
  intro: string;
  steps: string[];
  destination: { to: string; label: string };
};

type LocaleDict = Partial<Record<WalkthroughId, Guide>>;

const EN: Record<WalkthroughId, Guide> = {
  create_session: {
    title: "Host your first session",
    intro: "You'll set the sport, venue, date, and capacity. Takes ~90 seconds.",
    steps: [
      "Tap Host session on the destination page",
      "Pick sport → venue → date → capacity",
      "Review and publish",
    ],
    destination: { to: "/sessions/new", label: "Open Host session" },
  },
  join_session: {
    title: "Join a session",
    intro: "Find a session near you and RSVP in one tap.",
    steps: [
      "Browse the sessions feed",
      "Open a card you like",
      "Tap Join — you'll get a QR check-in",
    ],
    destination: { to: "/discover", label: "Discover sessions" },
  },
  check_in_qr: {
    title: "Check in with QR",
    intro: "Show the host your QR at the venue to mark you as attended.",
    steps: [
      "Open your session from Home or the Sessions tab",
      "Tap Show QR / Check in",
      "Let the host scan — you'll see a confirmation",
    ],
    destination: { to: "/sessions/mine", label: "My sessions" },
  },
  update_profile: {
    title: "Complete your profile",
    intro: "Add your phone, city, and photo so hosts recognize you.",
    steps: [
      "Open Edit profile",
      "Add or update phone (any country) and city",
      "Save — the tick confirms the format",
    ],
    destination: { to: "/settings/account/edit", label: "Edit profile" },
  },
  find_mosque: {
    title: "Find the nearest mosque",
    intro: "Deen tab shows prayer times, Qibla, and closest mosque.",
    steps: [
      "Open the Deen tab",
      "Allow location if prompted",
      "See mosque distance, times, and Qibla",
    ],
    destination: { to: "/_tabs/deen", label: "Open Deen tab" },
  },
  sessions: {
    title: "Find your next session",
    intro: "The Sessions tab shows what's near you tonight and this weekend.",
    steps: [
      "Open the Sessions tab",
      "Filter by sport or when you're free",
      "Tap a session to see host, venue, and prayer context",
    ],
    destination: { to: "/discover", label: "Open Sessions" },
  },
  profile: {
    title: "Polish your profile",
    intro: "A complete profile helps hosts and teammates trust you fast.",
    steps: [
      "Open Edit profile",
      "Set photo, phone, city",
      "Save — your tier ring updates automatically",
    ],
    destination: { to: "/settings/account/edit", label: "Edit profile" },
  },
  deen: {
    title: "Deen essentials",
    intro: "Prayer times, Qibla, and nearest mosque — one tab.",
    steps: [
      "Open the Deen tab",
      "Allow location for local prayer times",
      "Tap the mosque card for directions",
    ],
    destination: { to: "/_tabs/deen", label: "Open Deen" },
  },
  store: {
    title: "Store & boosts",
    intro: "Browse gear picked by ILWIR players and check active XP boosts.",
    steps: [
      "Open the Store tab",
      "Look for Community picks & Trending gear",
      "Active boosts show in your Profile banner",
    ],
    destination: { to: "/_tabs/store", label: "Open Store" },
  },
};

// Concise translations for the top-level metadata (title + intro).
// Steps and destination fall back to EN when omitted — enough to make
// the guide feel native while we translate the rest incrementally.
const MS: LocaleDict = {
  create_session: { ...EN.create_session, title: "Anjurkan sesi pertama anda", intro: "Pilih sukan, tempat, tarikh, dan kapasiti. Ambil masa ~90 saat." },
  join_session: { ...EN.join_session, title: "Sertai sesi", intro: "Cari sesi berdekatan dan sahkan kehadiran dalam satu ketukan." },
  check_in_qr: { ...EN.check_in_qr, title: "Daftar masuk dengan QR", intro: "Tunjukkan QR anda kepada penganjur di tempat sesi." },
  update_profile: { ...EN.update_profile, title: "Lengkapkan profil anda", intro: "Tambah telefon, bandar, dan foto." },
  find_mosque: { ...EN.find_mosque, title: "Cari masjid terdekat", intro: "Tab Deen menunjukkan waktu solat, Kiblat, dan masjid terdekat." },
  sessions: { ...EN.sessions, title: "Cari sesi seterusnya", intro: "Tab Sesi menunjukkan yang berdekatan malam ini." },
  profile: { ...EN.profile, title: "Kemas kini profil", intro: "Profil lengkap membina kepercayaan pantas." },
  deen: { ...EN.deen, title: "Deen penting", intro: "Waktu solat, Kiblat, masjid terdekat — satu tab." },
  store: { ...EN.store, title: "Kedai & boost", intro: "Peralatan pilihan pemain ILWIR & XP boost aktif." },
};

const AR: LocaleDict = {
  create_session: { ...EN.create_session, title: "استضف جلستك الأولى", intro: "اختر الرياضة والمكان والتاريخ والسعة. ~90 ثانية." },
  join_session: { ...EN.join_session, title: "انضم إلى جلسة", intro: "اعثر على جلسة قريبة وأكد حضورك بضغطة." },
  check_in_qr: { ...EN.check_in_qr, title: "سجّل الدخول بـ QR", intro: "أظهر رمز QR للمنظّم عند الوصول." },
  update_profile: { ...EN.update_profile, title: "أكمل ملفك", intro: "أضف الهاتف والمدينة والصورة." },
  find_mosque: { ...EN.find_mosque, title: "أقرب مسجد", intro: "تبويب الدين يعرض الأوقات والقبلة وأقرب مسجد." },
  sessions: { ...EN.sessions, title: "ابحث عن جلستك القادمة", intro: "تبويب الجلسات يعرض ما هو قريب الليلة." },
  profile: { ...EN.profile, title: "حسّن ملفك", intro: "الملف الكامل يبني الثقة بسرعة." },
  deen: { ...EN.deen, title: "أساسيات الدين", intro: "الأوقات، القبلة، أقرب مسجد — تبويب واحد." },
  store: { ...EN.store, title: "المتجر والدفعات", intro: "معدات يختارها لاعبو ILWIR." },
};

const ID: LocaleDict = {
  create_session: { ...EN.create_session, title: "Selenggarakan sesi pertama", intro: "Pilih olahraga, tempat, tanggal, kapasitas. Sekitar 90 detik." },
  join_session: { ...EN.join_session, title: "Ikut sesi", intro: "Temukan sesi terdekat dan RSVP sekali sentuh." },
  check_in_qr: { ...EN.check_in_qr, title: "Check-in dengan QR", intro: "Tunjukkan QR kamu ke host di tempat." },
  update_profile: { ...EN.update_profile, title: "Lengkapi profil", intro: "Tambah nomor telepon, kota, dan foto." },
  find_mosque: { ...EN.find_mosque, title: "Masjid terdekat", intro: "Tab Deen: jadwal salat, kiblat, masjid terdekat." },
  sessions: { ...EN.sessions, title: "Cari sesi berikutnya", intro: "Tab Sesi menampilkan yang dekat malam ini." },
  profile: { ...EN.profile, title: "Rapikan profil", intro: "Profil lengkap membangun kepercayaan." },
  deen: { ...EN.deen, title: "Deen esensial", intro: "Salat, kiblat, masjid — satu tab." },
  store: { ...EN.store, title: "Toko & boost", intro: "Perlengkapan pilihan pemain ILWIR." },
};

const TR: LocaleDict = {
  create_session: { ...EN.create_session, title: "İlk seansını düzenle", intro: "Spor, mekan, tarih ve kontenjan seç. ~90 saniye." },
  join_session: { ...EN.join_session, title: "Bir seansa katıl", intro: "Yakınında bir seans bul, tek dokunuşla katıl." },
  check_in_qr: { ...EN.check_in_qr, title: "QR ile giriş", intro: "Mekanda ev sahibine QR'ini göster." },
  update_profile: { ...EN.update_profile, title: "Profilini tamamla", intro: "Telefon, şehir ve fotoğraf ekle." },
  find_mosque: { ...EN.find_mosque, title: "En yakın cami", intro: "Deen sekmesi: namaz vakitleri, kıble, en yakın cami." },
  sessions: { ...EN.sessions, title: "Sıradaki seansını bul", intro: "Bu akşam yakında olanı gör." },
  profile: { ...EN.profile, title: "Profilini parlat", intro: "Tam profil hızlı güven yaratır." },
  deen: { ...EN.deen, title: "Deen temelleri", intro: "Vakitler, kıble, cami — tek sekmede." },
  store: { ...EN.store, title: "Mağaza & boost", intro: "ILWIR oyuncularının seçtiği ekipman." },
};

const UR: LocaleDict = {
  create_session: { ...EN.create_session, title: "اپنی پہلی سیشن کی میزبانی کریں", intro: "کھیل، مقام، تاریخ اور گنجائش منتخب کریں۔" },
  join_session: { ...EN.join_session, title: "سیشن میں شامل ہوں", intro: "قریبی سیشن ڈھونڈیں اور ایک ٹیپ سے RSVP کریں۔" },
  check_in_qr: { ...EN.check_in_qr, title: "QR سے چیک ان", intro: "مقام پر ہوسٹ کو اپنا QR دکھائیں۔" },
  update_profile: { ...EN.update_profile, title: "پروفائل مکمل کریں", intro: "فون، شہر اور تصویر شامل کریں۔" },
  find_mosque: { ...EN.find_mosque, title: "قریب ترین مسجد", intro: "دین ٹیب: اوقاتِ نماز، قبلہ، قریبی مسجد۔" },
  sessions: { ...EN.sessions, title: "اگلا سیشن ڈھونڈیں", intro: "آج رات قریب کیا ہو رہا ہے دیکھیں۔" },
  profile: { ...EN.profile, title: "پروفائل چمکائیں", intro: "مکمل پروفائل تیزی سے اعتماد بناتی ہے۔" },
  deen: { ...EN.deen, title: "دین بنیادیں", intro: "اوقات، قبلہ، مسجد — ایک ٹیب۔" },
  store: { ...EN.store, title: "اسٹور اور بوسٹ", intro: "ILWIR کھلاڑیوں کا منتخب سامان۔" },
};

const FR: LocaleDict = {
  create_session: { ...EN.create_session, title: "Organisez votre première session", intro: "Choisissez sport, lieu, date et capacité. ~90 s." },
  join_session: { ...EN.join_session, title: "Rejoindre une session", intro: "Trouvez une session proche et confirmez en un geste." },
  check_in_qr: { ...EN.check_in_qr, title: "Check-in par QR", intro: "Montrez votre QR à l'organisateur sur place." },
  update_profile: { ...EN.update_profile, title: "Complétez votre profil", intro: "Ajoutez téléphone, ville et photo." },
  find_mosque: { ...EN.find_mosque, title: "Mosquée la plus proche", intro: "L'onglet Deen affiche horaires, Qibla et mosquée." },
  sessions: { ...EN.sessions, title: "Votre prochaine session", intro: "L'onglet Sessions montre ce qui est proche ce soir." },
  profile: { ...EN.profile, title: "Peaufinez votre profil", intro: "Un profil complet inspire confiance." },
  deen: { ...EN.deen, title: "Essentiels Deen", intro: "Horaires, Qibla, mosquée — un onglet." },
  store: { ...EN.store, title: "Boutique & boosts", intro: "Équipements choisis par les joueurs ILWIR." },
};

const DICTS: Record<Locale, LocaleDict> = {
  en: EN,
  ms: MS,
  ar: AR,
  id: ID,
  tr: TR,
  ur: UR,
  fr: FR,
};

export function isWalkthroughId(x: string): x is WalkthroughId {
  return (WALKTHROUGH_IDS as readonly string[]).includes(x);
}

/**
 * Look up a guide with locale fallback.
 * Returns `null` for unknown ids.
 */
export function getGuide(id: string, locale: Locale = "en"): Guide | null {
  if (!isWalkthroughId(id)) return null;
  const dict = DICTS[locale] ?? EN;
  const localized = dict[id];
  const fallback = EN[id];
  if (!localized) return fallback;
  // Merge: use localized where present, EN steps/destination when omitted.
  return {
    title: localized.title ?? fallback.title,
    intro: localized.intro ?? fallback.intro,
    steps: localized.steps?.length ? localized.steps : fallback.steps,
    destination: localized.destination ?? fallback.destination,
  };
}
