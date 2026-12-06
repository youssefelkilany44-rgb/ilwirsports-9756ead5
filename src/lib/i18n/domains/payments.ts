// Payment health copy (payments.*) and order status copy (order.*).
export const paymentsCopy = {
  en: {
    "order.awaitingPayment.eyebrow": "Awaiting payment",
    "order.awaitingPayment.title": "Your order is awaiting payment.",
    "order.awaitingPayment.body":
      "We haven't received a payment for this order yet. Complete payment to confirm it — nothing has been charged.",
    "payments.health.sharedVarsTitle": "Shared HitPay variables detected",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT are set. They are mode-agnostic and can mask a missing live key — a sandbox key in the shared var makes live look provisioned. Set the HITPAY_LIVE_* names before going live.",
    "payments.health.sandboxEnv": "sandbox credentials",
    "payments.health.liveEnv": "live credentials",
    "payments.health.key": "Key",
    "payments.health.salt": "Salt",
    "payments.health.webhookSalt": "Webhook salt",
    "payments.health.present": "present",
    "payments.health.absent": "absent",
  },
  ms: {
    "order.awaitingPayment.eyebrow": "Menunggu pembayaran",
    "order.awaitingPayment.title": "Pesanan anda menunggu pembayaran.",
    "order.awaitingPayment.body":
      "Kami belum menerima pembayaran untuk pesanan ini. Selesaikan pembayaran untuk mengesahkannya — tiada caj dikenakan.",
    "payments.health.sharedVarsTitle": "Pemboleh ubah HitPay dikongsi dikesan",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT telah ditetapkan. Ia tidak bergantung pada mod dan boleh menyembunyikan kunci live yang hilang — kunci sandbox dalam pemboleh ubah dikongsi membuat live kelihatan sedia. Tetapkan nama HITPAY_LIVE_* sebelum beralih ke live.",
    "payments.health.sandboxEnv": "kelayakan sandbox",
    "payments.health.liveEnv": "kelayakan live",
    "payments.health.key": "Kunci",
    "payments.health.salt": "Salt",
    "payments.health.webhookSalt": "Salt webhook",
    "payments.health.present": "ada",
    "payments.health.absent": "tiada",
  },
  ar: {
    "order.awaitingPayment.eyebrow": "في انتظار الدفع",
    "order.awaitingPayment.title": "طلبك في انتظار الدفع.",
    "order.awaitingPayment.body":
      "لم نتلقَّ دفعة لهذا الطلب بعد. أكمل الدفع لتأكيده — لم يتم خصم أي مبلغ.",
    "payments.health.sharedVarsTitle": "تم اكتشاف متغيرات HitPay المشتركة",
    "payments.health.sharedVarsBody":
      "تم تعيين HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT. إنها لا تعتمد على الوضع وقد تخفي مفتاح live مفقودًا — مفتاح sandbox في المتغير المشترك يجعل live يبدو مهيأً. عيّن أسماء HITPAY_LIVE_* قبل الانتقال إلى live.",
    "payments.health.sandboxEnv": "بيانات اعتماد sandbox",
    "payments.health.liveEnv": "بيانات اعتماد live",
    "payments.health.key": "المفتاح",
    "payments.health.salt": "Salt",
    "payments.health.webhookSalt": "Salt الـ webhook",
    "payments.health.present": "موجود",
    "payments.health.absent": "غائب",
  },
  id: {
    "order.awaitingPayment.eyebrow": "Menunggu pembayaran",
    "order.awaitingPayment.title": "Pesanan Anda menunggu pembayaran.",
    "order.awaitingPayment.body":
      "Kami belum menerima pembayaran untuk pesanan ini. Selesaikan pembayaran untuk mengonfirmasinya — tidak ada biaya yang dikenakan.",
    "payments.health.sharedVarsTitle": "Variabel HitPay bersama terdeteksi",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT telah diatur. Variabel ini tidak bergantung pada mode dan dapat menyembunyikan kunci live yang hilang — kunci sandbox di variabel bersama membuat live tampak siap. Atur nama HITPAY_LIVE_* sebelum beralih ke live.",
    "payments.health.sandboxEnv": "kredensial sandbox",
    "payments.health.liveEnv": "kredensial live",
    "payments.health.key": "Kunci",
    "payments.health.salt": "Salt",
    "payments.health.webhookSalt": "Salt webhook",
    "payments.health.present": "ada",
    "payments.health.absent": "tidak ada",
  },
  tr: {
    "order.awaitingPayment.eyebrow": "Ödeme bekleniyor",
    "order.awaitingPayment.title": "Siparişiniz ödeme bekliyor.",
    "order.awaitingPayment.body":
      "Bu sipariş için henüz ödeme almadık. Onaylamak için ödemeyi tamamlayın — hiçbir ücret alınmadı.",
    "payments.health.sharedVarsTitle": "Paylaşılan HitPay değişkenleri algılandı",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT ayarlı. Bunlar moddan bağımsızdır ve eksik bir live anahtarını gizleyebilir — paylaşılan değişkendeki sandbox anahtarı live'ı hazır gösterir. Live'a geçmeden önce HITPAY_LIVE_* adlarını ayarlayın.",
    "payments.health.sandboxEnv": "sandbox kimlik bilgileri",
    "payments.health.liveEnv": "live kimlik bilgileri",
    "payments.health.key": "Anahtar",
    "payments.health.salt": "Salt",
    "payments.health.webhookSalt": "Webhook salt",
    "payments.health.present": "mevcut",
    "payments.health.absent": "yok",
  },
  ur: {
    "order.awaitingPayment.eyebrow": "ادائیگی کا انتظار",
    "order.awaitingPayment.title": "آپ کا آرڈر ادائیگی کا منتظر ہے۔",
    "order.awaitingPayment.body":
      "ہمیں ابھی تک اس آرڈر کی ادائیگی موصول نہیں ہوئی۔ اس کی تصدیق کے لیے ادائیگی مکمل کریں — کوئی رقم نہیں لی گئی۔",
    "payments.health.sharedVarsTitle": "مشترکہ HitPay ویری ایبلز کا پتہ چلا",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT سیٹ ہیں۔ یہ موڈ سے آزاد ہیں اور غائب live کیز کو چھپا سکتے ہیں — مشترکہ ویری ایبل میں sandbox کی چابی live کو تیار دکھاتی ہے۔ live پر جانے سے پہلے HITPAY_LIVE_* نام سیٹ کریں۔",
    "payments.health.sandboxEnv": "sandbox اسناد",
    "payments.health.liveEnv": "live اسناد",
    "payments.health.key": "کی",
    "payments.health.salt": "سالٹ",
    "payments.health.webhookSalt": "ویب ہک سالٹ",
    "payments.health.present": "موجود",
    "payments.health.absent": "غائب",
  },
  fr: {
    "order.awaitingPayment.eyebrow": "En attente de paiement",
    "order.awaitingPayment.title": "Votre commande est en attente de paiement.",
    "order.awaitingPayment.body":
      "Nous n'avons pas encore reçu de paiement pour cette commande. Finalisez le paiement pour la confirmer — rien n'a été débité.",
    "payments.health.sharedVarsTitle": "Variables HitPay partagées détectées",
    "payments.health.sharedVarsBody":
      "HITPAY_API_KEY / HITPAY_SALT / HITPAY_WEBHOOK_SALT sont définis. Ils sont indépendants du mode et peuvent masquer une clé live manquante — une clé sandbox dans la variable partagée fait paraître live comme configuré. Définissez les noms HITPAY_LIVE_* avant de passer en live.",
    "payments.health.sandboxEnv": "identifiants sandbox",
    "payments.health.liveEnv": "identifiants live",
    "payments.health.key": "Clé",
    "payments.health.salt": "Sel",
    "payments.health.webhookSalt": "Sel de webhook",
    "payments.health.present": "présent",
    "payments.health.absent": "absent",
  },
  zh: {},
} as const;
