// Spec 023 RN-1b: review nudge copy (sessions.reviewNudge.*). The heads-up shown before a session ends (host and
// player), the host share card shown after it ends, and the player call to action. Drafted for ms, ar, id, tr, ur
// and fr: needs a native-speaker pass. Counts go in as {count} and {reviewed}; no XP figure appears anywhere, only
// "earns XP". Plural forms use .one / .other siblings, and every locale defines both so English never leaks in.
export const sessionsReviewNudgeCopy = {
  en: {
    "sessions.reviewNudge.heads.eyebrow": "Heads up",
    "sessions.reviewNudge.host.title": "Your review link arrives after the session",
    "sessions.reviewNudge.host.step1": "When the session ends, the review link appears here.",
    "sessions.reviewNudge.host.step2":
      "Share it in your players' WhatsApp group so they can review.",
    "sessions.reviewNudge.host.step3":
      "Reviews help give your session a real story page, and players earn XP for reviewing.",
    "sessions.reviewNudge.player.title": "You can review this session after it ends",
    "sessions.reviewNudge.player.step1": "Once the session ends, leave your review here.",
    "sessions.reviewNudge.earnsXp": "Reviewing counts you as played and earns XP.",
    "sessions.reviewNudge.starts": "Starts {when}",
    "sessions.reviewNudge.opens": "Reviews open {when}",
    "sessions.reviewNudge.gotIt": "Got it",
    "sessions.reviewNudge.progress": "{reviewed} of {count} players reviewed",
    "sessions.reviewNudge.progress.one": "{reviewed} of {count} player reviewed",
    "sessions.reviewNudge.progress.other": "{reviewed} of {count} players reviewed",
    "sessions.reviewNudge.share.eyebrow": "Your review link",
    "sessions.reviewNudge.share.title": "Send the review link to your players",
    "sessions.reviewNudge.share.body":
      "Reviews help give your session a real story page. Send the link to your WhatsApp group.",
    "sessions.reviewNudge.share.linkLabel": "Review link",
    "sessions.reviewNudge.share.whatsapp": "Share on WhatsApp",
    "sessions.reviewNudge.share.copy": "Copy link",
    "sessions.reviewNudge.share.copied": "Link copied",
    "sessions.reviewNudge.share.copyFailed": "Couldn't copy. Select the link above and copy it.",
    "sessions.reviewNudge.share.message":
      "Thank you for playing {title}. Reviewing counts you as played and earns XP: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "Thank you for playing. Reviewing counts you as played and earns XP: {url}",
    "sessions.reviewNudge.closes": "Reviews stay open until {when}.",
    "sessions.reviewNudge.cta.title": "Played in this session?",
    "sessions.reviewNudge.cta.button": "Review this session",
    "sessions.reviewNudge.cta.thanks": "Thank you. Your review is in.",
  },
  ms: {
    "sessions.reviewNudge.heads.eyebrow": "Makluman awal",
    "sessions.reviewNudge.host.title": "Pautan ulasan anda tiba selepas sesi",
    "sessions.reviewNudge.host.step1": "Apabila sesi tamat, pautan ulasan akan muncul di sini.",
    "sessions.reviewNudge.host.step2":
      "Kongsikannya dalam kumpulan WhatsApp pemain anda supaya mereka boleh mengulas.",
    "sessions.reviewNudge.host.step3":
      "Ulasan membantu memberi sesi anda halaman cerita yang sebenar, dan pemain memperoleh XP apabila mengulas.",
    "sessions.reviewNudge.player.title": "Anda boleh mengulas sesi ini selepas ia tamat",
    "sessions.reviewNudge.player.step1": "Apabila sesi tamat, tinggalkan ulasan anda di sini.",
    "sessions.reviewNudge.earnsXp": "Mengulas mengira anda telah bermain dan anda memperoleh XP.",
    "sessions.reviewNudge.starts": "Bermula {when}",
    "sessions.reviewNudge.opens": "Ulasan dibuka {when}",
    "sessions.reviewNudge.gotIt": "Faham",
    "sessions.reviewNudge.progress": "{reviewed} daripada {count} pemain sudah mengulas",
    "sessions.reviewNudge.progress.one": "{reviewed} daripada {count} pemain sudah mengulas",
    "sessions.reviewNudge.progress.other": "{reviewed} daripada {count} pemain sudah mengulas",
    "sessions.reviewNudge.share.eyebrow": "Pautan ulasan anda",
    "sessions.reviewNudge.share.title": "Hantar pautan ulasan kepada pemain anda",
    "sessions.reviewNudge.share.body":
      "Ulasan membantu memberi sesi anda halaman cerita yang sebenar. Hantar pautan ke kumpulan WhatsApp anda.",
    "sessions.reviewNudge.share.linkLabel": "Pautan ulasan",
    "sessions.reviewNudge.share.whatsapp": "Kongsi di WhatsApp",
    "sessions.reviewNudge.share.copy": "Salin pautan",
    "sessions.reviewNudge.share.copied": "Pautan disalin",
    "sessions.reviewNudge.share.copyFailed":
      "Tidak dapat menyalin. Pilih pautan di atas dan salin.",
    "sessions.reviewNudge.share.message":
      "Terima kasih kerana bermain {title}. Mengulas mengira anda telah bermain dan anda memperoleh XP: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "Terima kasih kerana bermain. Mengulas mengira anda telah bermain dan anda memperoleh XP: {url}",
    "sessions.reviewNudge.closes": "Ulasan kekal dibuka sehingga {when}.",
    "sessions.reviewNudge.cta.title": "Bermain dalam sesi ini?",
    "sessions.reviewNudge.cta.button": "Ulas sesi ini",
    "sessions.reviewNudge.cta.thanks": "Terima kasih. Ulasan anda telah diterima.",
  },
  ar: {
    "sessions.reviewNudge.heads.eyebrow": "للعلم",
    "sessions.reviewNudge.host.title": "يصلك رابط التقييم بعد انتهاء الجلسة",
    "sessions.reviewNudge.host.step1": "عند انتهاء الجلسة، يظهر رابط التقييم هنا.",
    "sessions.reviewNudge.host.step2": "شاركه في مجموعة واتساب الخاصة بلاعبيك ليتمكنوا من التقييم.",
    "sessions.reviewNudge.host.step3":
      "تساعد التقييمات على منح جلستك صفحة قصة حقيقية، ويكسب اللاعبون XP عند التقييم.",
    "sessions.reviewNudge.player.title": "يمكنك تقييم هذه الجلسة بعد انتهائها",
    "sessions.reviewNudge.player.step1": "بعد انتهاء الجلسة، اكتب تقييمك هنا.",
    "sessions.reviewNudge.earnsXp": "يُحتسب تقييمك مشاركةً في الجلسة ويكسبك XP.",
    "sessions.reviewNudge.starts": "تبدأ {when}",
    "sessions.reviewNudge.opens": "تُفتح التقييمات {when}",
    "sessions.reviewNudge.gotIt": "فهمت",
    "sessions.reviewNudge.progress": "تقييمات اللاعبين: {reviewed} من {count}",
    "sessions.reviewNudge.progress.one": "تقييمات اللاعبين: {reviewed} من {count}",
    "sessions.reviewNudge.progress.other": "تقييمات اللاعبين: {reviewed} من {count}",
    "sessions.reviewNudge.share.eyebrow": "رابط التقييم الخاص بك",
    "sessions.reviewNudge.share.title": "أرسل رابط التقييم إلى لاعبيك",
    "sessions.reviewNudge.share.body":
      "تساعد التقييمات على منح جلستك صفحة قصة حقيقية. أرسل الرابط إلى مجموعة واتساب.",
    "sessions.reviewNudge.share.linkLabel": "رابط التقييم",
    "sessions.reviewNudge.share.whatsapp": "مشاركة عبر واتساب",
    "sessions.reviewNudge.share.copy": "نسخ الرابط",
    "sessions.reviewNudge.share.copied": "تم نسخ الرابط",
    "sessions.reviewNudge.share.copyFailed": "تعذّر النسخ. حدّد الرابط أعلاه وانسخه.",
    "sessions.reviewNudge.share.message":
      "شكرًا لمشاركتك في {title}. يُحتسب تقييمك مشاركةً في الجلسة ويكسبك XP: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "شكرًا لمشاركتك. يُحتسب تقييمك مشاركةً في الجلسة ويكسبك XP: {url}",
    "sessions.reviewNudge.closes": "تبقى التقييمات مفتوحة حتى {when}.",
    "sessions.reviewNudge.cta.title": "هل شاركت في هذه الجلسة؟",
    "sessions.reviewNudge.cta.button": "قيّم هذه الجلسة",
    "sessions.reviewNudge.cta.thanks": "شكرًا. تم تسجيل تقييمك.",
  },
  id: {
    "sessions.reviewNudge.heads.eyebrow": "Perlu diketahui",
    "sessions.reviewNudge.host.title": "Tautan ulasanmu muncul setelah sesi",
    "sessions.reviewNudge.host.step1": "Saat sesi berakhir, tautan ulasan akan muncul di sini.",
    "sessions.reviewNudge.host.step2":
      "Bagikan ke grup WhatsApp pemainmu agar mereka bisa mengulas.",
    "sessions.reviewNudge.host.step3":
      "Ulasan membantu memberi sesimu halaman cerita yang nyata, dan pemain mendapatkan XP saat mengulas.",
    "sessions.reviewNudge.player.title": "Kamu bisa mengulas sesi ini setelah berakhir",
    "sessions.reviewNudge.player.step1": "Setelah sesi berakhir, tulis ulasanmu di sini.",
    "sessions.reviewNudge.earnsXp": "Mengulas membuatmu tercatat sudah bermain dan mendapatkan XP.",
    "sessions.reviewNudge.starts": "Dimulai {when}",
    "sessions.reviewNudge.opens": "Ulasan dibuka {when}",
    "sessions.reviewNudge.gotIt": "Mengerti",
    "sessions.reviewNudge.progress": "{reviewed} dari {count} pemain sudah mengulas",
    "sessions.reviewNudge.progress.one": "{reviewed} dari {count} pemain sudah mengulas",
    "sessions.reviewNudge.progress.other": "{reviewed} dari {count} pemain sudah mengulas",
    "sessions.reviewNudge.share.eyebrow": "Tautan ulasanmu",
    "sessions.reviewNudge.share.title": "Kirim tautan ulasan ke pemainmu",
    "sessions.reviewNudge.share.body":
      "Ulasan membantu memberi sesimu halaman cerita yang nyata. Kirim tautan ini ke grup WhatsApp.",
    "sessions.reviewNudge.share.linkLabel": "Tautan ulasan",
    "sessions.reviewNudge.share.whatsapp": "Bagikan ke WhatsApp",
    "sessions.reviewNudge.share.copy": "Salin tautan",
    "sessions.reviewNudge.share.copied": "Tautan disalin",
    "sessions.reviewNudge.share.copyFailed":
      "Tidak bisa menyalin. Pilih tautan di atas lalu salin.",
    "sessions.reviewNudge.share.message":
      "Terima kasih sudah bermain {title}. Mengulas membuatmu tercatat sudah bermain dan mendapatkan XP: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "Terima kasih sudah bermain. Mengulas membuatmu tercatat sudah bermain dan mendapatkan XP: {url}",
    "sessions.reviewNudge.closes": "Ulasan tetap dibuka sampai {when}.",
    "sessions.reviewNudge.cta.title": "Ikut bermain di sesi ini?",
    "sessions.reviewNudge.cta.button": "Ulas sesi ini",
    "sessions.reviewNudge.cta.thanks": "Terima kasih. Ulasanmu sudah masuk.",
  },
  tr: {
    "sessions.reviewNudge.heads.eyebrow": "Önceden bilgi",
    "sessions.reviewNudge.host.title": "Değerlendirme bağlantın oturumdan sonra gelir",
    "sessions.reviewNudge.host.step1": "Oturum bittiğinde değerlendirme bağlantısı burada görünür.",
    "sessions.reviewNudge.host.step2":
      "Oyuncuların değerlendirme yapabilmesi için WhatsApp grubunda paylaş.",
    "sessions.reviewNudge.host.step3":
      "Değerlendirmeler oturumuna gerçek bir hikâye sayfası kazandırmaya yardımcı olur ve oyuncular değerlendirme yaparak XP kazanır.",
    "sessions.reviewNudge.player.title": "Oturum bittikten sonra bu oturumu değerlendirebilirsin",
    "sessions.reviewNudge.player.step1": "Oturum bittiğinde değerlendirmeni buraya bırak.",
    "sessions.reviewNudge.earnsXp": "Değerlendirme yapmak seni oynamış sayar ve XP kazandırır.",
    "sessions.reviewNudge.starts": "Başlangıç: {when}",
    "sessions.reviewNudge.opens": "Değerlendirmeler açılır: {when}",
    "sessions.reviewNudge.gotIt": "Anladım",
    "sessions.reviewNudge.progress": "{reviewed} / {count} oyuncu değerlendirdi",
    "sessions.reviewNudge.progress.one": "{reviewed} / {count} oyuncu değerlendirdi",
    "sessions.reviewNudge.progress.other": "{reviewed} / {count} oyuncu değerlendirdi",
    "sessions.reviewNudge.share.eyebrow": "Değerlendirme bağlantın",
    "sessions.reviewNudge.share.title": "Değerlendirme bağlantısını oyuncularına gönder",
    "sessions.reviewNudge.share.body":
      "Değerlendirmeler oturumuna gerçek bir hikâye sayfası kazandırmaya yardımcı olur. Bağlantıyı WhatsApp grubuna gönder.",
    "sessions.reviewNudge.share.linkLabel": "Değerlendirme bağlantısı",
    "sessions.reviewNudge.share.whatsapp": "WhatsApp'ta paylaş",
    "sessions.reviewNudge.share.copy": "Bağlantıyı kopyala",
    "sessions.reviewNudge.share.copied": "Bağlantı kopyalandı",
    "sessions.reviewNudge.share.copyFailed": "Kopyalanamadı. Yukarıdaki bağlantıyı seçip kopyala.",
    "sessions.reviewNudge.share.message":
      "{title} oturumunda oynadığın için teşekkürler. Değerlendirme yapmak seni oynamış sayar ve XP kazandırır: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "Oynadığın için teşekkürler. Değerlendirme yapmak seni oynamış sayar ve XP kazandırır: {url}",
    "sessions.reviewNudge.closes": "Değerlendirmeler {when} tarihine kadar açık kalır.",
    "sessions.reviewNudge.cta.title": "Bu oturumda oynadın mı?",
    "sessions.reviewNudge.cta.button": "Bu oturumu değerlendir",
    "sessions.reviewNudge.cta.thanks": "Teşekkürler. Değerlendirmen kaydedildi.",
  },
  ur: {
    "sessions.reviewNudge.heads.eyebrow": "پیشگی اطلاع",
    "sessions.reviewNudge.host.title": "سیشن ختم ہونے کے بعد آپ کو جائزے کا لنک ملے گا",
    "sessions.reviewNudge.host.step1": "سیشن ختم ہونے پر جائزے کا لنک یہاں ظاہر ہوگا۔",
    "sessions.reviewNudge.host.step2":
      "اسے اپنے کھلاڑیوں کے واٹس ایپ گروپ میں شیئر کریں تاکہ وہ جائزہ دے سکیں۔",
    "sessions.reviewNudge.host.step3":
      "جائزے آپ کے سیشن کو ایک حقیقی کہانی والا صفحہ دینے میں مدد کرتے ہیں، اور جائزہ دینے پر کھلاڑی XP حاصل کرتے ہیں۔",
    "sessions.reviewNudge.player.title": "سیشن ختم ہونے کے بعد آپ اس کا جائزہ دے سکتے ہیں",
    "sessions.reviewNudge.player.step1": "سیشن ختم ہونے پر یہاں اپنا جائزہ لکھیں۔",
    "sessions.reviewNudge.earnsXp":
      "جائزہ دینے سے آپ کو کھیلنے والا شمار کیا جاتا ہے اور XP ملتا ہے۔",
    "sessions.reviewNudge.starts": "شروع: {when}",
    "sessions.reviewNudge.opens": "جائزے کھلیں گے: {when}",
    "sessions.reviewNudge.gotIt": "ٹھیک ہے",
    "sessions.reviewNudge.progress": "کھلاڑیوں کے جائزے: {reviewed} از {count}",
    "sessions.reviewNudge.progress.one": "کھلاڑیوں کے جائزے: {reviewed} از {count}",
    "sessions.reviewNudge.progress.other": "کھلاڑیوں کے جائزے: {reviewed} از {count}",
    "sessions.reviewNudge.share.eyebrow": "آپ کا جائزے کا لنک",
    "sessions.reviewNudge.share.title": "جائزے کا لنک اپنے کھلاڑیوں کو بھیجیں",
    "sessions.reviewNudge.share.body":
      "جائزے آپ کے سیشن کو ایک حقیقی کہانی والا صفحہ دینے میں مدد کرتے ہیں۔ لنک واٹس ایپ گروپ میں بھیجیں۔",
    "sessions.reviewNudge.share.linkLabel": "جائزے کا لنک",
    "sessions.reviewNudge.share.whatsapp": "واٹس ایپ پر شیئر کریں",
    "sessions.reviewNudge.share.copy": "لنک کاپی کریں",
    "sessions.reviewNudge.share.copied": "لنک کاپی ہو گیا",
    "sessions.reviewNudge.share.copyFailed":
      "کاپی نہیں ہو سکا۔ اوپر والا لنک منتخب کر کے کاپی کریں۔",
    "sessions.reviewNudge.share.message":
      "{title} میں کھیلنے کا شکریہ۔ جائزہ دینے سے آپ کو کھیلنے والا شمار کیا جاتا ہے اور XP ملتا ہے: {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "کھیلنے کا شکریہ۔ جائزہ دینے سے آپ کو کھیلنے والا شمار کیا جاتا ہے اور XP ملتا ہے: {url}",
    "sessions.reviewNudge.closes": "جائزے {when} تک کھلے رہیں گے۔",
    "sessions.reviewNudge.cta.title": "کیا آپ نے اس سیشن میں کھیلا؟",
    "sessions.reviewNudge.cta.button": "اس سیشن کا جائزہ دیں",
    "sessions.reviewNudge.cta.thanks": "شکریہ۔ آپ کا جائزہ درج ہو گیا ہے۔",
  },
  fr: {
    "sessions.reviewNudge.heads.eyebrow": "À savoir",
    "sessions.reviewNudge.host.title": "Votre lien d'avis arrive après la session",
    "sessions.reviewNudge.host.step1": "Une fois la session terminée, le lien d'avis apparaît ici.",
    "sessions.reviewNudge.host.step2":
      "Partagez-le dans le groupe WhatsApp de vos joueurs pour qu'ils puissent donner leur avis.",
    "sessions.reviewNudge.host.step3":
      "Les avis aident à donner à votre session une vraie page de récit, et les joueurs gagnent des XP en donnant leur avis.",
    "sessions.reviewNudge.player.title":
      "Vous pourrez donner votre avis une fois la session terminée",
    "sessions.reviewNudge.player.step1": "Une fois la session terminée, laissez votre avis ici.",
    "sessions.reviewNudge.earnsXp":
      "Donner votre avis vous compte comme joueur et vous fait gagner des XP.",
    "sessions.reviewNudge.starts": "Début : {when}",
    "sessions.reviewNudge.opens": "Avis ouverts : {when}",
    "sessions.reviewNudge.gotIt": "Compris",
    "sessions.reviewNudge.progress": "{reviewed} sur {count} joueurs ont donné leur avis",
    "sessions.reviewNudge.progress.one": "{reviewed} sur {count} joueur a donné son avis",
    "sessions.reviewNudge.progress.other": "{reviewed} sur {count} joueurs ont donné leur avis",
    "sessions.reviewNudge.share.eyebrow": "Votre lien d'avis",
    "sessions.reviewNudge.share.title": "Envoyez le lien d'avis à vos joueurs",
    "sessions.reviewNudge.share.body":
      "Les avis aident à donner à votre session une vraie page de récit. Envoyez le lien dans votre groupe WhatsApp.",
    "sessions.reviewNudge.share.linkLabel": "Lien d'avis",
    "sessions.reviewNudge.share.whatsapp": "Partager sur WhatsApp",
    "sessions.reviewNudge.share.copy": "Copier le lien",
    "sessions.reviewNudge.share.copied": "Lien copié",
    "sessions.reviewNudge.share.copyFailed":
      "Copie impossible. Sélectionnez le lien ci-dessus et copiez-le.",
    "sessions.reviewNudge.share.message":
      "Merci d'avoir joué {title}. Donner votre avis vous compte comme joueur et vous fait gagner des XP : {url}",
    "sessions.reviewNudge.share.messageNoTitle":
      "Merci d'avoir joué. Donner votre avis vous compte comme joueur et vous fait gagner des XP : {url}",
    "sessions.reviewNudge.closes": "Les avis restent ouverts jusqu'au {when}.",
    "sessions.reviewNudge.cta.title": "Vous avez joué dans cette session ?",
    "sessions.reviewNudge.cta.button": "Donner mon avis",
    "sessions.reviewNudge.cta.thanks": "Merci. Votre avis est enregistré.",
  },
} as const;
