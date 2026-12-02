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
  | "change_profile_photo"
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
  "change_profile_photo",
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
  change_profile_photo: {
    title: "Change profile photo",
    intro: "Update your athlete avatar in seconds — your photo saves automatically.",
    steps: [
      "Open Profile → Edit profile",
      "Tap Camera or Gallery on your avatar",
      "Crop to frame your face and tap Confirm — it saves automatically",
    ],
    destination: { to: "/settings/account/edit", label: "Change photo now" },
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
  create_session: {
    ...EN.create_session,
    title: "Anjurkan sesi pertama anda",
    intro: "Pilih sukan, tempat, tarikh, dan kapasiti. Ambil masa ~90 saat.",
    steps: [
      "Ketuk Anjur sesi di halaman destinasi",
      "Pilih sukan → tempat → tarikh → kapasiti",
      "Semak dan terbitkan",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "Sertai sesi",
    intro: "Cari sesi berdekatan dan sahkan kehadiran dalam satu ketukan.",
    steps: [
      "Layari suapan sesi",
      "Buka kad yang anda suka",
      "Ketuk Sertai — anda akan dapat QR daftar masuk",
    ],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "Daftar masuk dengan QR",
    intro: "Tunjukkan QR anda kepada penganjur di tempat sesi.",
    steps: [
      "Buka sesi anda dari Utama atau tab Sesi",
      "Ketuk Tunjuk QR",
      "Biar penganjur imbas — pengesahan akan muncul",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "Lengkapkan profil anda",
    intro: "Tambah telefon, bandar, dan foto.",
    steps: [
      "Buka Edit profil",
      "Tambah telefon (mana-mana negara) dan bandar",
      "Simpan — tanda ✓ mengesahkan format",
    ],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "Cari masjid terdekat",
    intro: "Tab Deen menunjukkan waktu solat, Kiblat, dan masjid terdekat.",
    steps: [
      "Buka tab Deen",
      "Benarkan lokasi jika diminta",
      "Lihat jarak masjid, waktu, dan Kiblat",
    ],
  },
  sessions: {
    ...EN.sessions,
    title: "Cari sesi seterusnya",
    intro: "Tab Sesi menunjukkan yang berdekatan malam ini.",
  },
  profile: {
    ...EN.profile,
    title: "Kemas kini profil",
    intro: "Profil lengkap membina kepercayaan pantas.",
  },
  deen: {
    ...EN.deen,
    title: "Deen penting",
    intro: "Waktu solat, Kiblat, masjid terdekat — satu tab.",
  },
  store: {
    ...EN.store,
    title: "Kedai & boost",
    intro: "Peralatan pilihan pemain ILWIR & XP boost aktif.",
  },
};

const AR: LocaleDict = {
  create_session: {
    ...EN.create_session,
    title: "استضف جلستك الأولى",
    intro: "اختر الرياضة والمكان والتاريخ والسعة. ~90 ثانية.",
    steps: [
      "اضغط 'استضف جلسة' في صفحة الوجهة",
      "اختر الرياضة ← المكان ← التاريخ ← السعة",
      "راجع وانشر",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "انضم إلى جلسة",
    intro: "اعثر على جلسة قريبة وأكد حضورك بضغطة.",
    steps: ["تصفح قائمة الجلسات", "افتح البطاقة التي تعجبك", "اضغط 'انضم' — ستحصل على رمز QR"],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "سجّل الدخول بـ QR",
    intro: "أظهر رمز QR للمنظّم عند الوصول.",
    steps: [
      "افتح جلستك من الرئيسية أو تبويب الجلسات",
      "اضغط 'أظهر QR'",
      "دع المنظّم يمسحه — سترى التأكيد",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "أكمل ملفك",
    intro: "أضف الهاتف والمدينة والصورة.",
    steps: ["افتح 'تعديل الملف'", "أضف الهاتف (أي دولة) والمدينة", "احفظ — علامة ✓ تؤكد الصيغة"],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "أقرب مسجد",
    intro: "تبويب الدين يعرض الأوقات والقبلة وأقرب مسجد.",
    steps: ["افتح تبويب الدين", "اسمح بالموقع إذا طُلب", "شاهد المسافة والأوقات والقبلة"],
  },
  sessions: {
    ...EN.sessions,
    title: "ابحث عن جلستك القادمة",
    intro: "تبويب الجلسات يعرض ما هو قريب الليلة.",
  },
  profile: { ...EN.profile, title: "حسّن ملفك", intro: "الملف الكامل يبني الثقة بسرعة." },
  deen: { ...EN.deen, title: "أساسيات الدين", intro: "الأوقات، القبلة، أقرب مسجد — تبويب واحد." },
  store: { ...EN.store, title: "المتجر والدفعات", intro: "معدات يختارها لاعبو ILWIR." },
};

const ID: LocaleDict = {
  create_session: {
    ...EN.create_session,
    title: "Selenggarakan sesi pertama",
    intro: "Pilih olahraga, tempat, tanggal, kapasitas. Sekitar 90 detik.",
    steps: [
      "Ketuk Buat sesi di halaman tujuan",
      "Pilih olahraga → tempat → tanggal → kapasitas",
      "Tinjau dan publikasikan",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "Ikut sesi",
    intro: "Temukan sesi terdekat dan RSVP sekali sentuh.",
    steps: [
      "Jelajahi feed sesi",
      "Buka kartu yang kamu suka",
      "Ketuk Ikut — kamu dapat QR check-in",
    ],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "Check-in dengan QR",
    intro: "Tunjukkan QR kamu ke host di tempat.",
    steps: [
      "Buka sesimu dari Beranda atau tab Sesi",
      "Ketuk Tampilkan QR",
      "Biar host memindai — konfirmasi akan muncul",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "Lengkapi profil",
    intro: "Tambah nomor telepon, kota, dan foto.",
    steps: [
      "Buka Edit profil",
      "Tambah telepon (negara mana pun) dan kota",
      "Simpan — tanda ✓ konfirmasi format",
    ],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "Masjid terdekat",
    intro: "Tab Deen: jadwal salat, kiblat, masjid terdekat.",
    steps: [
      "Buka tab Deen",
      "Izinkan lokasi jika diminta",
      "Lihat jarak masjid, jadwal, dan kiblat",
    ],
  },
  sessions: {
    ...EN.sessions,
    title: "Cari sesi berikutnya",
    intro: "Tab Sesi menampilkan yang dekat malam ini.",
  },
  profile: {
    ...EN.profile,
    title: "Rapikan profil",
    intro: "Profil lengkap membangun kepercayaan.",
  },
  deen: { ...EN.deen, title: "Deen esensial", intro: "Salat, kiblat, masjid — satu tab." },
  store: { ...EN.store, title: "Toko & boost", intro: "Perlengkapan pilihan pemain ILWIR." },
};

const TR: LocaleDict = {
  create_session: {
    ...EN.create_session,
    title: "İlk seansını düzenle",
    intro: "Spor, mekan, tarih ve kontenjan seç. ~90 saniye.",
    steps: [
      "Hedef sayfada 'Seans düzenle'ye dokun",
      "Spor → mekan → tarih → kontenjan seç",
      "Gözden geçir ve yayınla",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "Bir seansa katıl",
    intro: "Yakınında bir seans bul, tek dokunuşla katıl.",
    steps: ["Seans akışına göz at", "Beğendiğin kartı aç", "Katıl'a dokun — QR check-in alırsın"],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "QR ile giriş",
    intro: "Mekanda ev sahibine QR'ini göster.",
    steps: [
      "Ana sayfa veya Seanslar'dan seansını aç",
      "QR Göster'e dokun",
      "Ev sahibi tarasın — onay göreceksin",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "Profilini tamamla",
    intro: "Telefon, şehir ve fotoğraf ekle.",
    steps: [
      "Profili düzenle'yi aç",
      "Telefon (herhangi bir ülke) ve şehir ekle",
      "Kaydet — ✓ işareti formatı onaylar",
    ],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "En yakın cami",
    intro: "Deen sekmesi: namaz vakitleri, kıble, en yakın cami.",
    steps: ["Deen sekmesini aç", "İstenirse konuma izin ver", "Mesafe, vakitler ve kıbleyi gör"],
  },
  sessions: {
    ...EN.sessions,
    title: "Sıradaki seansını bul",
    intro: "Bu akşam yakında olanı gör.",
  },
  profile: { ...EN.profile, title: "Profilini parlat", intro: "Tam profil hızlı güven yaratır." },
  deen: { ...EN.deen, title: "Deen temelleri", intro: "Vakitler, kıble, cami — tek sekmede." },
  store: { ...EN.store, title: "Mağaza & boost", intro: "ILWIR oyuncularının seçtiği ekipman." },
};

const UR: LocaleDict = {
  create_session: {
    ...EN.create_session,
    title: "اپنی پہلی سیشن کی میزبانی کریں",
    intro: "کھیل، مقام، تاریخ اور گنجائش منتخب کریں۔",
    steps: [
      "منزل والے صفحے پر 'سیشن میزبانی' دبائیں",
      "کھیل ← مقام ← تاریخ ← گنجائش منتخب کریں",
      "جائزہ لیں اور شائع کریں",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "سیشن میں شامل ہوں",
    intro: "قریبی سیشن ڈھونڈیں اور ایک ٹیپ سے RSVP کریں۔",
    steps: ["سیشن فیڈ دیکھیں", "پسندیدہ کارڈ کھولیں", "'شامل ہوں' دبائیں — QR ملے گا"],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "QR سے چیک ان",
    intro: "مقام پر ہوسٹ کو اپنا QR دکھائیں۔",
    steps: [
      "ہوم یا سیشنز سے اپنا سیشن کھولیں",
      "'QR دکھائیں' دبائیں",
      "ہوسٹ کو اسکین کرنے دیں — تصدیق نظر آئے گی",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "پروفائل مکمل کریں",
    intro: "فون، شہر اور تصویر شامل کریں۔",
    steps: [
      "'پروفائل ترمیم' کھولیں",
      "فون (کوئی بھی ملک) اور شہر شامل کریں",
      "محفوظ کریں — ✓ فارمیٹ کی تصدیق کرتا ہے",
    ],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "قریب ترین مسجد",
    intro: "دین ٹیب: اوقاتِ نماز، قبلہ، قریبی مسجد۔",
    steps: [
      "دین ٹیب کھولیں",
      "درخواست پر لوکیشن کی اجازت دیں",
      "مسجد کا فاصلہ، اوقات اور قبلہ دیکھیں",
    ],
  },
  sessions: {
    ...EN.sessions,
    title: "اگلا سیشن ڈھونڈیں",
    intro: "آج رات قریب کیا ہو رہا ہے دیکھیں۔",
  },
  profile: {
    ...EN.profile,
    title: "پروفائل چمکائیں",
    intro: "مکمل پروفائل تیزی سے اعتماد بناتی ہے۔",
  },
  deen: { ...EN.deen, title: "دین بنیادیں", intro: "اوقات، قبلہ، مسجد — ایک ٹیب۔" },
  store: { ...EN.store, title: "اسٹور اور بوسٹ", intro: "ILWIR کھلاڑیوں کا منتخب سامان۔" },
};

const FR: LocaleDict = {
  create_session: {
    ...EN.create_session,
    title: "Organisez votre première session",
    intro: "Choisissez sport, lieu, date et capacité. ~90 s.",
    steps: [
      "Touchez 'Organiser une session' sur la page de destination",
      "Sport → lieu → date → capacité",
      "Vérifiez et publiez",
    ],
  },
  join_session: {
    ...EN.join_session,
    title: "Rejoindre une session",
    intro: "Trouvez une session proche et confirmez en un geste.",
    steps: [
      "Parcourez le fil des sessions",
      "Ouvrez une carte qui vous plaît",
      "Touchez Rejoindre — vous recevrez un QR",
    ],
  },
  check_in_qr: {
    ...EN.check_in_qr,
    title: "Check-in par QR",
    intro: "Montrez votre QR à l'organisateur sur place.",
    steps: [
      "Ouvrez votre session depuis Accueil ou Sessions",
      "Touchez Afficher le QR",
      "Laissez l'organisateur scanner — confirmation",
    ],
  },
  update_profile: {
    ...EN.update_profile,
    title: "Complétez votre profil",
    intro: "Ajoutez téléphone, ville et photo.",
    steps: [
      "Ouvrez Modifier le profil",
      "Ajoutez téléphone (tout pays) et ville",
      "Enregistrez — ✓ confirme le format",
    ],
  },
  find_mosque: {
    ...EN.find_mosque,
    title: "Mosquée la plus proche",
    intro: "L'onglet Deen affiche horaires, Qibla et mosquée.",
    steps: [
      "Ouvrez l'onglet Deen",
      "Autorisez la localisation si demandée",
      "Voyez distance, horaires et Qibla",
    ],
  },
  sessions: {
    ...EN.sessions,
    title: "Votre prochaine session",
    intro: "L'onglet Sessions montre ce qui est proche ce soir.",
  },
  profile: {
    ...EN.profile,
    title: "Peaufinez votre profil",
    intro: "Un profil complet inspire confiance.",
  },
  deen: { ...EN.deen, title: "Essentiels Deen", intro: "Horaires, Qibla, mosquée — un onglet." },
  store: {
    ...EN.store,
    title: "Boutique & boosts",
    intro: "Équipements choisis par les joueurs ILWIR.",
  },
};

const ZH: LocaleDict = {
  deen: { ...EN.deen, title: "信仰与礼拜", intro: "礼拜时间、朝向与附近清真寺一站查看。" },
  store: {
    ...EN.store,
    title: "商店与装备",
    intro: "ILWIR 球友严选球衣与运动装备。",
  },
};

const DICTS: Record<Locale, LocaleDict> = {
  en: EN,
  ms: MS,
  ar: AR,
  id: ID,
  tr: TR,
  ur: UR,
  fr: FR,
  zh: ZH,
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
