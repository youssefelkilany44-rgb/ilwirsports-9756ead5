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
    unverifiedTip: `Review XP and attendance XP are separate. Your review can earn +${XP} XP without the blue tick. To earn 40 attendance XP, join the session and show your player QR to the host for check-in from 30 minutes before kickoff until the session ends. If you played but missed check-in, ask the host to review your attendance evidence. A review alone cannot verify attendance. If you joined and played but missed the scan, select the attendance-claim checkbox in the review to request independent verification.`,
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
    memberFeedbackPrompt: "Share honest feedback for 10 review XP. Verified attendance (+40 XP) is separate and requires approved proof of playing.",
    reviewSavedWithXp: "Review saved. You earned {xpAmount} XP for honest feedback.",
    memberReviewSaved: "Review saved for moderation. You earned 10 review XP. The separate 40 attendance XP needs a verified check-in or approved attendance proof. Next time, join the session and show your player QR to the host between 30 minutes before kickoff and the end. Played but missed the scan? Ask the host to review your attendance evidence.",
  },
  ms: {
    verifiedBadge: "Kehadiran disahkan",
    unverifiedTip: `Ulasan anda dihantar untuk semakan tanpa tanda biru. Lain kali, imbas kod QR daftar masuk hos kira-kira 30 minit sebelum mula untuk dapat lencana disahkan + +${XP} XP dan dikira dalam penarafan rasmi.`,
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
    memberFeedbackPrompt: "Kongsi maklum balas jujur untuk 10 XP ulasan. Ulasan tanpa pengesahan ini bukan bukti kehadiran.",
    reviewSavedWithXp: "Ulasan disimpan. Anda mendapat {xpAmount} XP atas maklum balas yang jujur.",
    memberReviewSaved: "Ulasan disimpan untuk semakan. Anda mendapat 10 XP ulasan, bukan XP kehadiran.",
  },
  ar: {
    verifiedBadge: "حضور موثق",
    unverifiedTip: `تم إرسال تقييمك للمراجعة بدون العلامة الزرقاء. في المرة القادمة، امسح رمز QR لتسجيل الحضور مع المضيف قبل البداية بنحو 30 دقيقة لتحصل على شارة التوثيق + +${XP} XP ويُحتسب تقييمك في المعدل الرسمي.`,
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
    memberFeedbackPrompt: "شارك رأيك الصادق لتحصل على 10 XP للتقييم. هذا التقييم غير الموثق ليس دليلاً على الحضور.",
    reviewSavedWithXp: "تم حفظ التقييم. حصلت على {xpAmount} XP مقابل ملاحظاتك الصادقة.",
    memberReviewSaved: "تم حفظ التقييم للمراجعة. حصلت على 10 XP للتقييم، وليس للحضور.",
  },
  zh: {
    verifiedBadge: "已验证出勤",
    unverifiedTip: `您的评价已提交审核，但未带蓝标。下次请在开场前约 30 分钟扫描主办方的签到二维码，即可获得认证徽章与 +${XP} XP，并计入官方评分。`,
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
    memberFeedbackPrompt: "真实反馈可获得 10 评价 XP。未经验证的评价不能证明出勤。",
    reviewSavedWithXp: "评价已保存。你因提供真实反馈获得了 {xpAmount} XP。",
    memberReviewSaved: "评价已保存，等待审核。你获得了 10 评价 XP，而不是出勤 XP。",
  },
  ta: {
    verifiedBadge: "உறுதிப்படுத்தப்பட்ட வருகை",
    unverifiedTip: `உங்கள் மதிப்புரை நீல குறியீடு இல்லாமல் மதிப்பாய்வுக்கு சமர்ப்பிக்கப்பட்டது. அடுத்த முறை ஆட்டம் தொடங்க 30 நிமிடங்களுக்கு முன் ஒருங்கிணைப்பாளரின் QR குறியீட்டை ஸ்கேன் செய்து உறுதிப்படுத்தப்பட்ட பேட்ஜ் + +${XP} XP பெறுங்கள்; இது அதிகாரப்பூர்வ மதிப்பீட்டில் கணக்கிடப்படும்.`,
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
    memberFeedbackPrompt: "நேர்மையான கருத்துக்கு 10 மதிப்புரை XP கிடைக்கும். உறுதிப்படுத்தப்படாத மதிப்புரை வருகைக்கான சான்று அல்ல.",
    reviewSavedWithXp:
      "மதிப்புரை சேமிக்கப்பட்டது. நேர்மையான கருத்துக்காக {xpAmount} XP பெற்றீர்கள்.",
    memberReviewSaved: "மதிப்புரை ஆய்வுக்காக சேமிக்கப்பட்டது. 10 மதிப்புரை XP கிடைத்தது; வருகை XP அல்ல.",
  },
  id: {
    verifiedBadge: "Kehadiran terverifikasi",
    unverifiedTip: `Ulasan Anda dikirim untuk ditinjau tanpa centang biru. Lain kali, pindai kode QR check-in host sekitar 30 menit sebelum mulai untuk meraih lencana terverifikasi + +${XP} XP dan dihitung dalam rating resmi.`,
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
    memberFeedbackPrompt: "Bagikan ulasan jujur untuk 10 XP ulasan. Ulasan belum terverifikasi bukan bukti kehadiran.",
    reviewSavedWithXp: "Ulasan tersimpan. Anda mendapat {xpAmount} XP atas ulasan yang jujur.",
    memberReviewSaved: "Ulasan disimpan untuk moderasi. Anda mendapat 10 XP ulasan, bukan XP kehadiran.",
  },
  tr: {
    verifiedBadge: "Doğrulanmış katılım",
    unverifiedTip: `Yorumunuz mavi tik olmadan incelemeye gönderildi. Bir dahaki sefere maçtan yaklaşık 30 dakika önce organizatörün QR giriş kodunu okutarak doğrulanmış rozet + +${XP} XP kazanın ve resmi puana dahil olun.`,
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
    memberFeedbackPrompt: "Dürüst geri bildirim için 10 yorum XP kazanın. Doğrulanmamış yorum katılım kanıtı değildir.",
    reviewSavedWithXp:
      "Değerlendirmen kaydedildi. Dürüst geri bildirimin için {xpAmount} XP kazandın.",
    memberReviewSaved: "Yorum inceleme için kaydedildi. Katılım XP değil, 10 yorum XP kazandınız.",
  },
  ur: {
    verifiedBadge: "تصدیق شدہ حاضری",
    unverifiedTip: `آپ کا جائزہ نیلے نشان کے بغیر جانچ کے لیے بھیج دیا گیا ہے۔ اگلی بار کھیل شروع ہونے سے تقریباً 30 منٹ پہلے میزبان کا چیک اِن QR کوڈ اسکین کریں تاکہ تصدیق شدہ بیج + +${XP} XP ملے اور آپ کا جائزہ سرکاری درجہ بندی میں شامل ہو۔`,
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
    memberFeedbackPrompt: "دیانت دار رائے پر 10 جائزہ XP حاصل کریں۔ غیر تصدیق شدہ جائزہ حاضری کا ثبوت نہیں۔",
    reviewSavedWithXp: "جائزہ محفوظ ہو گیا۔ دیانت دار رائے دینے پر آپ نے {xpAmount} XP حاصل کیا۔",
    memberReviewSaved: "جائزہ جانچ کے لیے محفوظ ہے۔ آپ کو 10 جائزہ XP ملے، حاضری کے XP نہیں۔",
  },
  fr: {
    verifiedBadge: "Présence vérifiée",
    unverifiedTip: `Votre avis est envoyé pour vérification sans badge bleu. La prochaine fois, scannez le QR code d'arrivée de l'organisateur environ 30 minutes avant le début pour obtenir le badge vérifié + +${XP} XP et contribuer à la note officielle.`,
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
    memberFeedbackPrompt: "Partagez un avis honnête pour 10 XP d’avis. Cet avis non vérifié ne prouve pas votre présence.",
    reviewSavedWithXp: "Avis enregistré. Vous avez gagné {xpAmount} XP pour votre retour honnête.",
    memberReviewSaved: "Avis enregistré pour modération. Vous avez gagné 10 XP d’avis, pas de présence.",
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
