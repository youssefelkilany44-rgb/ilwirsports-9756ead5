export const SUPPORTED_REVIEW_LOCALES = [
  "en",
  "ms",
  "ar",
  "zh",
  "ta",
  "id",
  "tr",
  "ur",
  "fr",
] as const;

export type SupportedReviewLocale = (typeof SUPPORTED_REVIEW_LOCALES)[number];

/** The XP a verified, honest review earns. Every surface reads it from here. */
export const REVIEW_XP_AMOUNT = 10;

export type ReviewGuestFormCopy = {
  guestBadge: string;
  guestName: string;
  guestEmail: string;
  turnstileLabel: string;
};

export type ReviewLocaleCopy = {
  verifiedBadge: string;
  unverifiedTip: string;
  signInNudge: string;
  signInCta: string;
  guestForm: ReviewGuestFormCopy;
  memoriesSaved: string;
  /** Shown after the review IS saved but its photos could not be uploaded. Never a save failure. */
  photoUploadWarning: string;
  honestFeedbackPrompt: string;
  memberFeedbackPrompt: string;
  reviewSavedWithXp: string;
  memberReviewSaved: string;
};

const XP = REVIEW_XP_AMOUNT;

export const REVIEW_I18N: Record<SupportedReviewLocale, ReviewLocaleCopy> = {
  en: {
    verifiedBadge: "Verified attendance",
    unverifiedTip: "Review XP and attendance XP are separate. A genuine joined non-host player who reviews an ended session earns 10 review XP and an additional 40 review-confirmed attendance XP. QR check-in is another attendance route, recorded separately. Hosts, guests and waitlisted users do not earn attendance XP through a review.",
    signInNudge: `Sign in to earn +${XP} XP and link this review to your profile — your draft stays saved`,
    signInCta: "Sign in & keep draft",
    guestForm: {
      guestBadge: "Guest",
      guestName: "Your name",
      guestEmail: "Your email (hashed for verification, never shown publicly)",
      turnstileLabel: "Turnstile security check",
    },
    memoriesSaved: "Saved to your Memories — view anytime in Profile → Gallery.",
    photoUploadWarning:
      "Your review is saved, but some photos could not be uploaded. You can add them again later from Profile → Gallery.",
    honestFeedbackPrompt:
      "Tell players what the session was like. Honest feedback earns {xpAmount} XP, whatever your rating.",
    memberFeedbackPrompt: "Share truthful feedback for 10 review XP. Eligible joined non-host players also receive 40 review-confirmed attendance XP after the session; a QR scan is optional.",
    reviewSavedWithXp: "Review saved. You earned {xpAmount} XP for honest feedback.",
    memberReviewSaved: "Review saved for moderation. You earned 10 review XP. If you joined and are an eligible non-host player, review-confirmed attendance also earns 40 XP. Guests and nonjoined reviewers do not qualify.",
  },
  ms: {
    verifiedBadge: "Kehadiran disahkan",
    unverifiedTip: "XP ulasan dan XP kehadiran adalah berasingan. Pemain bukan hos yang benar-benar menyertai sesi tamat dan menghantar ulasan layak menerima 10 XP ulasan serta 40 XP kehadiran melalui ulasan. Imbasan QR ialah cara lain yang direkodkan berasingan. Hos, tetamu dan senarai menunggu tidak layak mendapat XP kehadiran melalui ulasan.",
    signInNudge: `Log masuk untuk dapat +${XP} XP dan pautkan ulasan ini ke profil anda — draf anda kekal disimpan`,
    signInCta: "Log masuk & simpan draf",
    guestForm: {
      guestBadge: "Tetamu",
      guestName: "Nama anda",
      guestEmail: "E-mel anda (dihash untuk pengesahan, tidak pernah dipaparkan secara umum)",
      turnstileLabel: "Pengesahan keselamatan Turnstile",
    },
    memoriesSaved: "Disimpan ke Kenangan anda — lihat bila-bila masa di Profil → Galeri.",
    photoUploadWarning:
      "Ulasan anda telah disimpan, tetapi sebahagian foto tidak dapat dimuat naik. Anda boleh menambahkannya semula kemudian di Profil → Galeri.",
    honestFeedbackPrompt:
      "Ceritakan pengalaman sesi kepada pemain lain. Maklum balas jujur memberi {xpAmount} XP, tanpa mengira penilaian anda.",
    memberFeedbackPrompt: "Kongsi ulasan jujur untuk 10 XP. Pemain bukan hos yang sudah menyertai sesi tamat juga layak mendapat 40 XP kehadiran melalui ulasan tanpa perlu imbas QR.",
    reviewSavedWithXp: "Ulasan disimpan. Anda mendapat {xpAmount} XP atas maklum balas yang jujur.",
    memberReviewSaved: "Ulasan disimpan untuk moderasi. Anda mendapat 10 XP ulasan. Pemain bukan hos yang menyertai sesi dan layak juga menerima 40 XP kehadiran; tetamu tidak layak.",
  },
  ar: {
    verifiedBadge: "حضور موثق",
    unverifiedTip: "???? ??????? ????? ?????? ??????. ?????? ???? ???? ????? ??? ???? ?????? ???? ?????? ???? ??? ????? ????? ???? ??? 10 ???? ??????? ?40 ???? ?????? ?????? ????????. ??? QR ????? ???? ???? ??????? ??????. ?? ??? ???????? ?? ?????? ?? ???????? ????????? ???? ???? ?? ???????.",
    signInNudge: `سجّل الدخول لكسب +${XP} XP وربط هذا التقييم بملفك الشخصي — ستبقى مسودتك محفوظة`,
    signInCta: "تسجيل الدخول وحفظ المسودة",
    guestForm: {
      guestBadge: "ضيف",
      guestName: "اسمك",
      guestEmail: "بريدك الإلكتروني (يُجزأ للتحقق ولا يظهر علناً أبداً)",
      turnstileLabel: "تحقق الأمان Turnstile",
    },
    memoriesSaved: "تم الحفظ في ذكرياتك — يمكنك العرض في أي وقت من الملف الشخصي ← المعرض.",
    photoUploadWarning:
      "تم حفظ تقييمك، لكن تعذّر رفع بعض الصور. يمكنك إضافتها لاحقاً من الملف الشخصي ← المعرض.",
    honestFeedbackPrompt:
      "أخبر اللاعبين عن الجلسة. تمنح الملاحظات الصادقة {xpAmount} XP مهما كان تقييمك.",
    memberFeedbackPrompt: "???? ??????? ?????? ????? ??? 10 ???? ???????. ?????? ?????? ???? ???? ????? ???? ?????? ???? ????? ??? 40 ???? ???? ??? ?????? ??????? ??? ????? ??? QR.",
    reviewSavedWithXp: "تم حفظ التقييم. حصلت على {xpAmount} XP مقابل ملاحظاتك الصادقة.",
    memberReviewSaved: "???? ?????? ???????? ????? ??? 10 ???? ???????. ??? ??? ?????? ?????? ???? ????? ???? ??????? ????? ????? 40 ???? ???? ????? ????????? ?????? ??? ??????.",
  },
  zh: {
    verifiedBadge: "已验证出勤",
    unverifiedTip: "?? XP ??? XP ??????????????????????????????????? 10 ?? XP ?? 40 ?????? XP??? QR ??????????????????????????????????? XP?",
    signInNudge: `登录即可获得 +${XP} XP 并将此评价关联到您的个人资料——您的草稿会保留`,
    signInCta: "登录并保留草稿",
    guestForm: {
      guestBadge: "访客",
      guestName: "您的姓名",
      guestEmail: "您的邮箱（仅做哈希验证，绝不公开显示）",
      turnstileLabel: "Turnstile 安全验证",
    },
    memoriesSaved: "已保存到您的回忆——可随时在“个人资料 → 相册”中查看。",
    photoUploadWarning: "您的评价已保存，但部分照片未能上传。稍后可在“个人资料 → 相册”中重新添加。",
    honestFeedbackPrompt: "分享本次活动的体验。无论评分如何，真实反馈都可获得 {xpAmount} XP。",
    memberFeedbackPrompt: "??????? 10 ?? XP???????????????????????????? 40 ?? XP??? QR ???",
    reviewSavedWithXp: "评价已保存。你因提供真实反馈获得了 {xpAmount} XP。",
    memberReviewSaved: "??????????????? 10 ?? XP??????????????????? 40 ?? XP?????????",
  },
  ta: {
    verifiedBadge: "உறுதிப்படுத்தப்பட்ட வருகை",
    unverifiedTip: "????????? XP ??????? ????? XP ??????????? ??????????????. ??????? ???????? ???????? ??????? ????????? ?????? ?????? ????? ????????? ????????? ?????????????? 10 ????????? XP ??????? 40 ?????????-????? ????? XP ????? ????? ?????. QR ????? ???????? ??????????????. ??????, ??????????? ??????? ?????????????? ?????????? ????????? ???????????????.",
    signInNudge: `+${XP} XP பெறவும் இந்த மதிப்புரையை உங்கள் சுயவிவரத்துடன் இணைக்கவும் உள்நுழையவும் — உங்கள் வரைவு பாதுகாப்பாக சேமிக்கப்படும்`,
    signInCta: "உள்நுழைந்து வரைவை வைத்திரு",
    guestForm: {
      guestBadge: "விருந்தினர்",
      guestName: "உங்கள் பெயர்",
      guestEmail: "உங்கள் மின்னஞ்சல் (சரிபார்ப்புக்காக ஹேஷ் செய்யப்படும், பொதுவில் காட்டப்படாது)",
      turnstileLabel: "Turnstile பாதுகாப்பு சரிபார்ப்பு",
    },
    memoriesSaved:
      "உங்கள் நினைவுகளில் சேமிக்கப்பட்டது — சுயவிவரம் → கேலரியில் எப்போதும் பார்க்கலாம்.",
    photoUploadWarning:
      "உங்கள் மதிப்புரை சேமிக்கப்பட்டது, ஆனால் சில படங்களைப் பதிவேற்ற முடியவில்லை. பின்னர் சுயவிவரம் → கேலரியில் மீண்டும் சேர்க்கலாம்.",
    honestFeedbackPrompt:
      "அமர்வு எப்படி இருந்தது என்பதைப் பகிருங்கள். உங்கள் மதிப்பீடு எதுவாக இருந்தாலும் நேர்மையான கருத்துக்கு {xpAmount} XP கிடைக்கும்.",
    memberFeedbackPrompt: "????????? ????????????? 10 XP. ??????? ???????? ??????? ????????? ???????? ?????? ?????? ????????? QR ?????????? 40 ????? XP ??????????.",
    reviewSavedWithXp:
      "மதிப்புரை சேமிக்கப்பட்டது. நேர்மையான கருத்துக்காக {xpAmount} XP பெற்றீர்கள்.",
    memberReviewSaved: "????????? ???????????? ???????????????; 10 ????????? XP ?????????. ??????? ????????? ???????? ?????? ?????? ????????? ?????? 40 ????? XP ?????; ??????????????? ?????.",
  },
  id: {
    verifiedBadge: "Kehadiran terverifikasi",
    unverifiedTip: "XP ulasan dan XP kehadiran dihitung terpisah. Pemain non-host yang benar-benar bergabung dan mengikuti sesi selesai mendapat 10 XP ulasan serta 40 XP kehadiran melalui ulasan yang jujur. Check-in QR adalah jalur kehadiran lain dan dicatat terpisah. Host, tamu, dan pemain daftar tunggu tidak mendapat XP kehadiran dari ulasan.",
    signInNudge: `Masuk untuk mendapatkan +${XP} XP dan tautkan ulasan ini ke profil Anda — draf Anda tetap tersimpan`,
    signInCta: "Masuk & simpan draf",
    guestForm: {
      guestBadge: "Tamu",
      guestName: "Nama Anda",
      guestEmail: "Email Anda (di-hash untuk verifikasi, tidak pernah ditampilkan publik)",
      turnstileLabel: "Verifikasi keamanan Turnstile",
    },
    memoriesSaved: "Tersimpan di Kenangan Anda — lihat kapan saja di Profil → Galeri.",
    photoUploadWarning:
      "Ulasan Anda tersimpan, tetapi beberapa foto gagal diunggah. Anda dapat menambahkannya lagi nanti di Profil → Galeri.",
    honestFeedbackPrompt:
      "Ceritakan pengalaman sesi ini kepada pemain lain. Ulasan jujur mendapat {xpAmount} XP, apa pun rating Anda.",
    memberFeedbackPrompt: "Bagikan ulasan jujur untuk 10 XP ulasan. Pemain non-host yang telah bergabung dan memenuhi syarat juga mendapat 40 XP kehadiran setelah sesi berakhir tanpa harus scan QR.",
    reviewSavedWithXp: "Ulasan tersimpan. Anda mendapat {xpAmount} XP atas ulasan yang jujur.",
    memberReviewSaved: "Ulasan disimpan untuk moderasi. Anda mendapat 10 XP ulasan. Pemain non-host yang bergabung dan memenuhi syarat juga mendapat 40 XP kehadiran; tamu tidak memenuhi syarat.",
  },
  tr: {
    verifiedBadge: "Doğrulanmış katılım",
    unverifiedTip: "Yorum XP ve kat?l?m XP ayr? hesaplan?r. Sona eren oturuma ger?ekten kat?lan ev sahibi olmayan oyuncu, d?r?st bir yorumla 10 yorum XP ve 40 yorumla do?rulanm?? kat?l?m XP kazan?r. QR giri?i ayr? kaydedilen di?er kat?l?m yoludur. Ev sahipleri, misafirler ve bekleme listesindekiler yorumla kat?l?m XP kazanamaz.",
    signInNudge: `+${XP} XP kazanmak ve bu yorumu profilinize bağlamak için giriş yapın — taslağınız kayıtlı kalır`,
    signInCta: "Giriş yap ve taslağı koru",
    guestForm: {
      guestBadge: "Misafir",
      guestName: "Adınız",
      guestEmail: "E-posta adresiniz (doğrulama için özetlenir, asla herkese açık gösterilmez)",
      turnstileLabel: "Turnstile güvenlik doğrulaması",
    },
    memoriesSaved:
      "Anılarınıza kaydedildi — Profil → Galeri üzerinden istediğiniz zaman görüntüleyin.",
    photoUploadWarning:
      "Yorumunuz kaydedildi, ancak bazı fotoğraflar yüklenemedi. Daha sonra Profil → Galeri üzerinden tekrar ekleyebilirsiniz.",
    honestFeedbackPrompt:
      "Seansın nasıl geçtiğini oyunculara anlat. Dürüst geri bildirim, puanın ne olursa olsun {xpAmount} XP kazandırır.",
    memberFeedbackPrompt: "D?r?st yorum i?in 10 XP kazan?n. Oturuma kat?lan ve uygun olan ev sahibi olmayan oyuncular, QR taramas? olmadan da 40 kat?l?m XP al?r.",
    reviewSavedWithXp:
      "Değerlendirmen kaydedildi. Dürüst geri bildirimin için {xpAmount} XP kazandın.",
    memberReviewSaved: "Yorum moderasyon i?in kaydedildi; 10 yorum XP kazand?n?z. Kat?lm?? ve uygun olan ev sahibi olmayan oyuncular ayr?ca 40 kat?l?m XP al?r; misafirler alamaz.",
  },
  ur: {
    verifiedBadge: "تصدیق شدہ حاضری",
    unverifiedTip: "????? ?? XP ??? ????? ?? XP ??? ???? ??? ???? ???? ???? ??? ????? ??? ?? ???? ??? ?????? ?????? ??? ????? ???? ?? 10 ????? XP ??? ???? 40 ????? ?? ????? ??? ????? XP ???? ???? ??? QR ??? ??? ????? ?? ??? ????? ??? ??????? ????? ??? ?????? ?? ????? ???? ????? ?? ????? XP ???? ?????",
    signInNudge: `اپنے جائزے کو پروفائل سے جوڑنے اور +${XP} XP حاصل کرنے کے لیے سائن اِن کریں — آپ کا مسودہ محفوظ رہے گا`,
    signInCta: "سائن اِن کریں اور مسودہ محفوظ رکھیں",
    guestForm: {
      guestBadge: "مہمان",
      guestName: "آپ کا نام",
      guestEmail: "آپ کا ای میل (تصدیق کے لیے ہیش کیا جاتا ہے، عوامی طور پر کبھی نہیں دکھایا جاتا)",
      turnstileLabel: "Turnstile سیکیورٹی چیک",
    },
    memoriesSaved: "آپ کی یادوں میں محفوظ — پروفائل → گیلری میں کسی بھی وقت دیکھیں۔",
    photoUploadWarning:
      "آپ کا جائزہ محفوظ ہو گیا، لیکن کچھ تصاویر اپ لوڈ نہیں ہو سکیں۔ آپ انہیں بعد میں پروفائل → گیلری سے دوبارہ شامل کر سکتے ہیں۔",
    honestFeedbackPrompt:
      "کھلاڑیوں کو بتائیں کہ سیشن کیسا رہا۔ دیانت دار رائے پر آپ کی درجہ بندی سے قطع نظر {xpAmount} XP ملتا ہے۔",
    memberFeedbackPrompt: "??? ????? ?? 10 XP ???? ???? ??? ??? ?????? ?????? ?? ???? ??? ???? ????? QR ????? ?? ???? ??? 40 ????? XP ???? ????",
    reviewSavedWithXp: "جائزہ محفوظ ہو گیا۔ دیانت دار رائے دینے پر آپ نے {xpAmount} XP حاصل کیا۔",
    memberReviewSaved: "????? ???? ?? ??? ????? ???? ?? ?? 10 ????? XP ???? ??? ??? ?????? ???? ?????? ???? 40 ????? XP ???? ???? ????? ??? ?????",
  },
  fr: {
    verifiedBadge: "Présence vérifiée",
    unverifiedTip: "Les XP d?avis et de pr?sence sont distincts. Un joueur non organisateur ayant r?ellement rejoint une s?ance termin?e re?oit 10 XP pour son avis sinc?re et 40 XP de pr?sence attest?e par avis. Le check-in QR est une autre m?thode, enregistr?e s?par?ment. Les organisateurs, invit?s et personnes en liste d?attente ne gagnent pas de XP de pr?sence via un avis.",
    signInNudge: `Connectez-vous pour gagner +${XP} XP et associer cet avis à votre profil — votre brouillon restera enregistré`,
    signInCta: "Se connecter et garder le brouillon",
    guestForm: {
      guestBadge: "Invité",
      guestName: "Votre nom",
      guestEmail: "Votre e-mail (haché pour vérification, jamais affiché publiquement)",
      turnstileLabel: "Vérification de sécurité Turnstile",
    },
    memoriesSaved: "Enregistré dans vos souvenirs — retrouvez-le dans Profil → Galerie.",
    photoUploadWarning:
      "Votre avis est enregistré, mais certaines photos n'ont pas pu être importées. Vous pourrez les ajouter plus tard depuis Profil → Galerie.",
    honestFeedbackPrompt:
      "Décrivez la session aux joueurs. Un avis honnête rapporte {xpAmount} XP, quelle que soit votre note.",
    memberFeedbackPrompt: "Partagez un avis sinc?re pour 10 XP. Les joueurs non organisateurs ayant particip? et remplissant les conditions re?oivent aussi 40 XP de pr?sence apr?s la s?ance, sans QR obligatoire.",
    reviewSavedWithXp: "Avis enregistré. Vous avez gagné {xpAmount} XP pour votre retour honnête.",
    memberReviewSaved: "Avis enregistr? pour mod?ration. Vous gagnez 10 XP d?avis. Les joueurs non organisateurs ayant r?ellement particip? et ?ligibles re?oivent aussi 40 XP de pr?sence; les invit?s n?y ont pas droit.",
  },
};

export function getReviewLocaleCopy(locale?: string | null): ReviewLocaleCopy {
  const normalized = (locale ?? "en").trim().toLowerCase().split("-")[0] as SupportedReviewLocale;
  return REVIEW_I18N[normalized] ?? REVIEW_I18N.en;
}

export function formatReviewXpCopy(
  copy: string,
  xpAmount: number,
  locale: SupportedReviewLocale,
): string {
  const localizedAmount = new Intl.NumberFormat(locale).format(xpAmount);
  return copy.replace(/\{xpAmount\}/g, localizedAmount);
}

export type StoredReviewDraft = {
  sessionId: string;
  stars: number;
  tags: string[];
  reviewText: string;
  consentPublic: boolean;
  guestName?: string;
  guestEmail?: string;
};

export function reviewDraftStorageKey(sessionId: string): string {
  return `ilwir:review-draft:${sessionId}`;
}

export function saveReviewDraftToSessionStorage(
  sessionId: string,
  draft: Partial<StoredReviewDraft>,
): StoredReviewDraft {
  const payload: StoredReviewDraft = {
    sessionId,
    stars: typeof draft.stars === "number" ? draft.stars : 0,
    tags: Array.isArray(draft.tags) ? [...draft.tags] : [],
    reviewText: typeof draft.reviewText === "string" ? draft.reviewText : "",
    consentPublic: Boolean(draft.consentPublic),
    ...(typeof draft.guestName === "string" ? { guestName: draft.guestName } : {}),
    ...(typeof draft.guestEmail === "string" ? { guestEmail: draft.guestEmail } : {}),
  };

  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(reviewDraftStorageKey(sessionId), JSON.stringify(payload));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }

  return payload;
}

export function loadReviewDraftFromSessionStorage(sessionId: string): StoredReviewDraft | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(reviewDraftStorageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredReviewDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : sessionId,
      stars: typeof parsed.stars === "number" ? parsed.stars : 0,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === "string")
        : [],
      reviewText: typeof parsed.reviewText === "string" ? parsed.reviewText : "",
      consentPublic: Boolean(parsed.consentPublic),
      ...(typeof parsed.guestName === "string" ? { guestName: parsed.guestName } : {}),
      ...(typeof parsed.guestEmail === "string" ? { guestEmail: parsed.guestEmail } : {}),
    };
  } catch {
    return null;
  }
}

export function clearReviewDraftFromSessionStorage(sessionId: string): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(reviewDraftStorageKey(sessionId));
    }
  } catch {
    // Ignore storage errors
  }
}
