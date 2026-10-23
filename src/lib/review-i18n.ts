export const SUPPORTED_REVIEW_LOCALES = ["en", "ms", "ar", "zh", "ta", "id", "tr"] as const;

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
};

const XP = REVIEW_XP_AMOUNT;

export const REVIEW_I18N: Record<SupportedReviewLocale, ReviewLocaleCopy> = {
  en: {
    verifiedBadge: "Verified attendance",
    unverifiedTip: `Your review is submitted for review without the blue tick. Next time, scan the host's QR check-in code about 30 minutes before kickoff to earn the verified badge + +${XP} XP and count toward the official rating.`,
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
    memoriesSaved: "உங்கள் நினைவுகளில் சேமிக்கப்பட்டது — சுயவிவரம் → கேலரியில் எப்போதும் பார்க்கலாம்.",
    photoUploadWarning:
      "உங்கள் மதிப்புரை சேமிக்கப்பட்டது, ஆனால் சில படங்களைப் பதிவேற்ற முடியவில்லை. பின்னர் சுயவிவரம் → கேலரியில் மீண்டும் சேர்க்கலாம்.",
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
    memoriesSaved: "Anılarınıza kaydedildi — Profil → Galeri üzerinden istediğiniz zaman görüntüleyin.",
    photoUploadWarning:
      "Yorumunuz kaydedildi, ancak bazı fotoğraflar yüklenemedi. Daha sonra Profil → Galeri üzerinden tekrar ekleyebilirsiniz.",
  },
};

export function getReviewLocaleCopy(locale?: string | null): ReviewLocaleCopy {
  const normalized = (locale ?? "en").trim().toLowerCase().split("-")[0] as SupportedReviewLocale;
  return REVIEW_I18N[normalized] ?? REVIEW_I18N.en;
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
      tags: Array.isArray(parsed.tags) ? parsed.tags.filter((t): t is string => typeof t === "string") : [],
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
