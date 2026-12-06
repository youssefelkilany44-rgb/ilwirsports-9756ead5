/**
 * settings support domain (prefix "ssu."): Help & FAQ page and the
 * order-aware contact-support page. Batch 6 of the i18n sweep.
 * English is byte-identical to the source literals. Non-English locales are
 * draft translations pending native review.
 * NOTE: the FAQ route also emits a static JSON-LD block from head(), which
 * runs outside React and stays English for now.
 */
export const settingsSupportCopy = {
  en: {
    "ssu.helpEyebrow": "Help",
    "ssu.faq.title": "FAQ",
    "ssu.contactSupport": "Contact support",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "What is ILWIR?",
    "ssu.faq.a1":
      "ILWIR is a luxury operating system for Muslim athletes — sessions, clubs, deen, and community held together by Barakah.",
    "ssu.faq.q2": "How do I host a session?",
    "ssu.faq.a2":
      "Open Sessions, tap the host button, choose your sport, time, venue and capacity. Invitations and chat are created automatically.",
    "ssu.faq.q3": "How do invites and joining work?",
    "ssu.faq.a3":
      "You can share a session link, QR code, or invite friends directly. Hosts can approve requests when the session requires it.",
    "ssu.faq.q4": "What is Barakah mode?",
    "ssu.faq.a4":
      "Barakah mode calms the interface, honors prayer windows, and surfaces Islamic ambience like dhikr, Jumu'ah cues, and a Ramadan glow.",
    "ssu.faq.q5": "How do I change notifications?",
    "ssu.faq.a5":
      "Settings → Notifications. You can test a real push, set quiet hours, and tune per-category alerts.",
    "ssu.faq.q6": "How do I export my data?",
    "ssu.faq.a6":
      "Settings → Data → Export my data. You'll download a full JSON archive of your profile, sessions, notifications, blocks, and reports.",
    "ssu.faq.q7": "How do I delete my account?",
    "ssu.faq.a7":
      "Settings → Data → Delete account. Deletion happens after a 30-day grace period — you can cancel any time during that window.",
    "ssu.faq.q8": "I found a bug or have feedback. How do I reach you?",
    "ssu.faq.a8": "Email support@ilwirsports.app and we'll respond within two business days.",
    "ssu.contact.aboutPrefix": "About order ",
    "ssu.contact.refundPrefix": "Refund request for order ",
    "ssu.contact.aboutSuffix":
      "Your first message carries this reference so we know which order you mean.",
    "ssu.contact.refundSuffix":
      "Tell us why and our team will review it — refunds are issued by a human, not automatically.",
    "ssu.contact.prefillAbout": "About order {ref}: ",
    "ssu.contact.prefillRefund": "Refund request for order {ref}: ",
  },
  ms: {
    "ssu.helpEyebrow": "Bantuan",
    "ssu.faq.title": "Soalan Lazim",
    "ssu.contactSupport": "Hubungi sokongan",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "Apakah ILWIR?",
    "ssu.faq.a1":
      "ILWIR ialah sistem operasi mewah untuk atlet Muslim — sesi, kelab, deen dan komuniti disatukan oleh Barakah.",
    "ssu.faq.q2": "Bagaimana saya menganjurkan sesi?",
    "ssu.faq.a2":
      "Buka Sesi, ketik butang hos, pilih sukan, masa, tempat dan kapasiti anda. Jemputan dan sembang diwujudkan secara automatik.",
    "ssu.faq.q3": "Bagaimana jemputan dan penyertaan berfungsi?",
    "ssu.faq.a3":
      "Anda boleh berkongsi pautan sesi, kod QR, atau menjemput rakan secara langsung. Hos boleh meluluskan permintaan apabila sesi memerlukannya.",
    "ssu.faq.q4": "Apakah mod Barakah?",
    "ssu.faq.a4":
      "Mod Barakah menenangkan antara muka, menghormati waktu solat, dan memaparkan suasana Islamik seperti zikir, isyarat Jumaat dan seri Ramadan.",
    "ssu.faq.q5": "Bagaimana saya menukar pemberitahuan?",
    "ssu.faq.a5":
      "Tetapan → Pemberitahuan. Anda boleh menguji push sebenar, menetapkan waktu senyap dan melaras makluman mengikut kategori.",
    "ssu.faq.q6": "Bagaimana saya mengeksport data saya?",
    "ssu.faq.a6":
      "Tetapan → Data → Eksport data saya. Anda akan memuat turun arkib JSON penuh profil, sesi, pemberitahuan, sekatan dan laporan anda.",
    "ssu.faq.q7": "Bagaimana saya memadam akaun saya?",
    "ssu.faq.a7":
      "Tetapan → Data → Padam akaun. Pemadaman berlaku selepas tempoh tangguh 30 hari — anda boleh membatalkan pada bila-bila masa dalam tempoh itu.",
    "ssu.faq.q8": "Saya menemui pepijat atau mempunyai maklum balas. Bagaimana saya menghubungi anda?",
    "ssu.faq.a8": "E-mel support@ilwirsports.app dan kami akan membalas dalam dua hari bekerja.",
    "ssu.contact.aboutPrefix": "Perihal pesanan ",
    "ssu.contact.refundPrefix": "Permintaan bayaran balik untuk pesanan ",
    "ssu.contact.aboutSuffix":
      "Mesej pertama anda membawa rujukan ini supaya kami tahu pesanan yang anda maksudkan.",
    "ssu.contact.refundSuffix":
      "Beritahu kami sebabnya dan pasukan kami akan menyemaknya — bayaran balik dikeluarkan oleh manusia, bukan secara automatik.",
    "ssu.contact.prefillAbout": "Perihal pesanan {ref}: ",
    "ssu.contact.prefillRefund": "Permintaan bayaran balik untuk pesanan {ref}: ",
  },
  ar: {
    "ssu.helpEyebrow": "المساعدة",
    "ssu.faq.title": "الأسئلة الشائعة",
    "ssu.contactSupport": "تواصل مع الدعم",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "ما هو ILWIR؟",
    "ssu.faq.a1":
      "ILWIR نظام تشغيل فاخر للرياضيين المسلمين — الجلسات والأندية والدين والمجتمع تربطها البركة.",
    "ssu.faq.q2": "كيف أستضيف جلسة؟",
    "ssu.faq.a2":
      "افتح الجلسات، اضغط زر الاستضافة، اختر رياضتك ووقتك ومكانك وسعتك. تُنشأ الدعوات والدردشة تلقائيًا.",
    "ssu.faq.q3": "كيف تعمل الدعوات والانضمام؟",
    "ssu.faq.a3":
      "يمكنك مشاركة رابط الجلسة أو رمز QR أو دعوة الأصدقاء مباشرة. يمكن للمضيفين الموافقة على الطلبات عندما تتطلب الجلسة ذلك.",
    "ssu.faq.q4": "ما هو وضع البركة؟",
    "ssu.faq.a4":
      "وضع البركة يهدّئ الواجهة، ويحترم أوقات الصلاة، ويعرض أجواء إسلامية مثل الذكر وإشارات الجمعة ووهج رمضان.",
    "ssu.faq.q5": "كيف أغيّر الإشعارات؟",
    "ssu.faq.a5":
      "الإعدادات ← الإشعارات. يمكنك اختبار إشعار فعلي، وضبط ساعات الهدوء، وضبط التنبيهات حسب الفئة.",
    "ssu.faq.q6": "كيف أصدّر بياناتي؟",
    "ssu.faq.a6":
      "الإعدادات ← البيانات ← تصدير بياناتي. ستنزّل أرشيف JSON كاملًا لملفك وجلساتك وإشعاراتك وحظرك وبلاغاتك.",
    "ssu.faq.q7": "كيف أحذف حسابي؟",
    "ssu.faq.a7":
      "الإعدادات ← البيانات ← حذف الحساب. يتم الحذف بعد فترة سماح مدتها 30 يومًا — يمكنك الإلغاء في أي وقت خلالها.",
    "ssu.faq.q8": "وجدت خطأ أو لدي ملاحظات. كيف أتواصل معكم؟",
    "ssu.faq.a8": "راسل support@ilwirsports.app وسنرد خلال يومي عمل.",
    "ssu.contact.aboutPrefix": "بخصوص الطلب ",
    "ssu.contact.refundPrefix": "طلب استرداد للطلب ",
    "ssu.contact.aboutSuffix": "رسالتك الأولى تحمل هذا المرجع حتى نعرف الطلب الذي تقصده.",
    "ssu.contact.refundSuffix":
      "أخبرنا بالسبب وسيراجعه فريقنا — الاسترداد يصدره شخص حقيقي وليس تلقائيًا.",
    "ssu.contact.prefillAbout": "بخصوص الطلب {ref}: ",
    "ssu.contact.prefillRefund": "طلب استرداد للطلب {ref}: ",
  },
  id: {
    "ssu.helpEyebrow": "Bantuan",
    "ssu.faq.title": "FAQ",
    "ssu.contactSupport": "Hubungi dukungan",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "Apa itu ILWIR?",
    "ssu.faq.a1":
      "ILWIR adalah sistem operasi mewah untuk atlet Muslim — sesi, klub, deen, dan komunitas yang disatukan oleh Barakah.",
    "ssu.faq.q2": "Bagaimana cara mengadakan sesi?",
    "ssu.faq.a2":
      "Buka Sesi, ketuk tombol host, pilih olahraga, waktu, tempat, dan kapasitas. Undangan dan chat dibuat otomatis.",
    "ssu.faq.q3": "Bagaimana cara kerja undangan dan bergabung?",
    "ssu.faq.a3":
      "Kamu bisa membagikan tautan sesi, kode QR, atau mengundang teman langsung. Host bisa menyetujui permintaan bila sesi memerlukannya.",
    "ssu.faq.q4": "Apa itu mode Barakah?",
    "ssu.faq.a4":
      "Mode Barakah menenangkan antarmuka, menghormati waktu salat, dan menampilkan nuansa Islami seperti zikir, isyarat Jumat, dan kilau Ramadan.",
    "ssu.faq.q5": "Bagaimana cara mengubah notifikasi?",
    "ssu.faq.a5":
      "Pengaturan → Notifikasi. Kamu bisa menguji push sungguhan, mengatur jam tenang, dan menyesuaikan notifikasi per kategori.",
    "ssu.faq.q6": "Bagaimana cara mengekspor data saya?",
    "ssu.faq.a6":
      "Pengaturan → Data → Ekspor data saya. Kamu akan mengunduh arsip JSON lengkap berisi profil, sesi, notifikasi, blokir, dan laporanmu.",
    "ssu.faq.q7": "Bagaimana cara menghapus akun saya?",
    "ssu.faq.a7":
      "Pengaturan → Data → Hapus akun. Penghapusan terjadi setelah masa tenggang 30 hari — kamu bisa membatalkan kapan saja selama masa itu.",
    "ssu.faq.q8": "Saya menemukan bug atau punya masukan. Bagaimana menghubungi kalian?",
    "ssu.faq.a8": "Email support@ilwirsports.app dan kami akan membalas dalam dua hari kerja.",
    "ssu.contact.aboutPrefix": "Tentang pesanan ",
    "ssu.contact.refundPrefix": "Permintaan refund untuk pesanan ",
    "ssu.contact.aboutSuffix":
      "Pesan pertamamu membawa referensi ini agar kami tahu pesanan yang kamu maksud.",
    "ssu.contact.refundSuffix":
      "Beri tahu kami alasannya dan tim kami akan meninjaunya — refund diterbitkan oleh manusia, bukan otomatis.",
    "ssu.contact.prefillAbout": "Tentang pesanan {ref}: ",
    "ssu.contact.prefillRefund": "Permintaan refund untuk pesanan {ref}: ",
  },
  tr: {
    "ssu.helpEyebrow": "Yardım",
    "ssu.faq.title": "SSS",
    "ssu.contactSupport": "Destekle iletişim",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "ILWIR nedir?",
    "ssu.faq.a1":
      "ILWIR, Müslüman sporcular için lüks bir işletim sistemidir — seanslar, kulüpler, din ve topluluk Bereket ile bir arada tutulur.",
    "ssu.faq.q2": "Nasıl seans düzenlerim?",
    "ssu.faq.a2":
      "Seanslar'ı açın, ev sahibi düğmesine dokunun, sporunuzu, saatinizi, mekanınızı ve kapasitenizi seçin. Davetler ve sohbet otomatik oluşturulur.",
    "ssu.faq.q3": "Davetler ve katılım nasıl çalışır?",
    "ssu.faq.a3":
      "Bir seans bağlantısı veya QR kodu paylaşabilir ya da arkadaşlarınızı doğrudan davet edebilirsiniz. Seans gerektirdiğinde ev sahipleri istekleri onaylayabilir.",
    "ssu.faq.q4": "Bereket modu nedir?",
    "ssu.faq.a4":
      "Bereket modu arayüzü sakinleştirir, namaz vakitlerine saygı gösterir ve zikir, Cuma işaretleri ve Ramazan ışıltısı gibi İslami bir ambiyans sunar.",
    "ssu.faq.q5": "Bildirimleri nasıl değiştiririm?",
    "ssu.faq.a5":
      "Ayarlar → Bildirimler. Gerçek bir bildirim test edebilir, sessiz saatler ayarlayabilir ve kategori bazında uyarıları düzenleyebilirsiniz.",
    "ssu.faq.q6": "Verilerimi nasıl dışa aktarırım?",
    "ssu.faq.a6":
      "Ayarlar → Veriler → Verilerimi dışa aktar. Profilinizin, seanslarınızın, bildirimlerinizin, engellemelerinizin ve raporlarınızın tam bir JSON arşivini indirirsiniz.",
    "ssu.faq.q7": "Hesabımı nasıl silerim?",
    "ssu.faq.a7":
      "Ayarlar → Veriler → Hesabı sil. Silme, 30 günlük ek sürenin ardından gerçekleşir — bu süre içinde istediğiniz zaman iptal edebilirsiniz.",
    "ssu.faq.q8": "Bir hata buldum veya geri bildirimim var. Size nasıl ulaşırım?",
    "ssu.faq.a8": "support@ilwirsports.app adresine e-posta gönderin, iki iş günü içinde yanıt verelim.",
    "ssu.contact.aboutPrefix": "Sipariş hakkında ",
    "ssu.contact.refundPrefix": "Sipariş için iade talebi ",
    "ssu.contact.aboutSuffix":
      "İlk mesajınız bu referansı taşır, böylece hangi siparişi kastettiğinizi biliriz.",
    "ssu.contact.refundSuffix":
      "Nedenini bize bildirin, ekibimiz incelesin — iadeler otomatik değil, bir insan tarafından yapılır.",
    "ssu.contact.prefillAbout": "Sipariş hakkında {ref}: ",
    "ssu.contact.prefillRefund": "Sipariş için iade talebi {ref}: ",
  },
  ur: {
    "ssu.helpEyebrow": "مدد",
    "ssu.faq.title": "عمومی سوالات",
    "ssu.contactSupport": "سپورٹ سے رابطہ کریں",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "ILWIR کیا ہے؟",
    "ssu.faq.a1":
      "ILWIR مسلمان کھلاڑیوں کے لیے ایک عالیشان آپریٹنگ سسٹم ہے — سیشنز، کلبز، دین اور کمیونٹی برکت سے جُڑے ہوئے ہیں۔",
    "ssu.faq.q2": "میں سیشن کیسے ہوسٹ کروں؟",
    "ssu.faq.a2":
      "سیشنز کھولیں، ہوسٹ بٹن دبائیں، اپنی کھیل، وقت، مقام اور گنجائش منتخب کریں۔ دعوتیں اور چیٹ خودکار طور پر بن جاتی ہیں۔",
    "ssu.faq.q3": "دعوتیں اور شمولیت کیسے کام کرتی ہیں؟",
    "ssu.faq.a3":
      "آپ سیشن لنک، QR کوڈ شیئر کر سکتے ہیں یا دوستوں کو براہ راست مدعو کر سکتے ہیں۔ سیشن کے تقاضے کے مطابق ہوسٹ درخواستیں منظور کر سکتے ہیں۔",
    "ssu.faq.q4": "برکت موڈ کیا ہے؟",
    "ssu.faq.a4":
      "برکت موڈ انٹرفیس کو پُرسکون کرتا ہے، اوقاتِ نماز کا احترام کرتا ہے، اور ذکر، جمعہ کے اشاروں اور رمضان کی چمک جیسی اسلامی فضا پیش کرتا ہے۔",
    "ssu.faq.q5": "میں اطلاعات کیسے بدلوں؟",
    "ssu.faq.a5":
      "ترتیبات ← اطلاعات۔ آپ حقیقی پش آزما سکتے ہیں، خاموش اوقات مقرر کر سکتے ہیں، اور ہر زمرے کی الرٹس ایڈجسٹ کر سکتے ہیں۔",
    "ssu.faq.q6": "میں اپنا ڈیٹا کیسے ایکسپورٹ کروں؟",
    "ssu.faq.a6":
      "ترتیبات ← ڈیٹا ← میرا ڈیٹا ایکسپورٹ کریں۔ آپ اپنی پروفائل، سیشنز، اطلاعات، بلاکس اور رپورٹس کا مکمل JSON آرکائیو ڈاؤن لوڈ کریں گے۔",
    "ssu.faq.q7": "میں اپنا اکاؤنٹ کیسے حذف کروں؟",
    "ssu.faq.a7":
      "ترتیبات ← ڈیٹا ← اکاؤنٹ حذف کریں۔ حذف 30 دن کی مہلت کے بعد ہوتا ہے — اس مدت میں کبھی بھی منسوخ کر سکتے ہیں۔",
    "ssu.faq.q8": "مجھے کوئی بگ ملا ہے یا رائے دینی ہے۔ آپ سے کیسے رابطہ کروں؟",
    "ssu.faq.a8": "support@ilwirsports.app پر ای میل کریں اور ہم دو کاروباری دنوں میں جواب دیں گے۔",
    "ssu.contact.aboutPrefix": "آرڈر کے بارے میں ",
    "ssu.contact.refundPrefix": "آرڈر کی رقم واپسی کی درخواست ",
    "ssu.contact.aboutSuffix":
      "آپ کا پہلا پیغام یہ حوالہ ساتھ لے کر آتا ہے تاکہ ہمیں معلوم ہو کہ آپ کس آرڈر کا ذکر کر رہے ہیں۔",
    "ssu.contact.refundSuffix":
      "ہمیں وجہ بتائیں اور ہماری ٹیم اس کا جائزہ لے گی — رقم واپسی خودکار نہیں بلکہ ایک انسان کرتا ہے۔",
    "ssu.contact.prefillAbout": "آرڈر کے بارے میں {ref}: ",
    "ssu.contact.prefillRefund": "آرڈر کی رقم واپسی کی درخواست {ref}: ",
  },
  fr: {
    "ssu.helpEyebrow": "Aide",
    "ssu.faq.title": "FAQ",
    "ssu.contactSupport": "Contacter le support",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "Qu'est-ce qu'ILWIR ?",
    "ssu.faq.a1":
      "ILWIR est un système d'exploitation de luxe pour les athlètes musulmans — sessions, clubs, foi et communauté unis par la Barakah.",
    "ssu.faq.q2": "Comment organiser une session ?",
    "ssu.faq.a2":
      "Ouvrez Sessions, touchez le bouton hôte, choisissez votre sport, l'horaire, le lieu et la capacité. Les invitations et le chat sont créés automatiquement.",
    "ssu.faq.q3": "Comment fonctionnent les invitations et la participation ?",
    "ssu.faq.a3":
      "Vous pouvez partager un lien de session, un QR code ou inviter des amis directement. Les hôtes peuvent approuver les demandes quand la session l'exige.",
    "ssu.faq.q4": "Qu'est-ce que le mode Barakah ?",
    "ssu.faq.a4":
      "Le mode Barakah apaise l'interface, respecte les horaires de prière et met en avant une ambiance islamique comme le dhikr, les repères du Jumu'ah et une lueur du Ramadan.",
    "ssu.faq.q5": "Comment modifier les notifications ?",
    "ssu.faq.a5":
      "Paramètres → Notifications. Vous pouvez tester une vraie notification push, définir des heures silencieuses et régler les alertes par catégorie.",
    "ssu.faq.q6": "Comment exporter mes données ?",
    "ssu.faq.a6":
      "Paramètres → Données → Exporter mes données. Vous téléchargerez une archive JSON complète de votre profil, sessions, notifications, blocages et signalements.",
    "ssu.faq.q7": "Comment supprimer mon compte ?",
    "ssu.faq.a7":
      "Paramètres → Données → Supprimer le compte. La suppression intervient après un délai de grâce de 30 jours — vous pouvez annuler à tout moment pendant ce délai.",
    "ssu.faq.q8": "J'ai trouvé un bug ou j'ai un retour. Comment vous joindre ?",
    "ssu.faq.a8": "Écrivez à support@ilwirsports.app et nous répondrons sous deux jours ouvrés.",
    "ssu.contact.aboutPrefix": "À propos de la commande ",
    "ssu.contact.refundPrefix": "Demande de remboursement pour la commande ",
    "ssu.contact.aboutSuffix":
      "Votre premier message porte cette référence pour que nous sachions de quelle commande il s'agit.",
    "ssu.contact.refundSuffix":
      "Dites-nous pourquoi et notre équipe l'examinera — les remboursements sont émis par un humain, pas automatiquement.",
    "ssu.contact.prefillAbout": "À propos de la commande {ref} : ",
    "ssu.contact.prefillRefund": "Demande de remboursement pour la commande {ref} : ",
  },
  zh: {
    "ssu.helpEyebrow": "帮助",
    "ssu.faq.title": "常见问题",
    "ssu.contactSupport": "联系客服",
    "ssu.signoff": "No Ego. Just ILWIR.",
    "ssu.faq.q1": "ILWIR 是什么？",
    "ssu.faq.a1": "ILWIR 是为穆斯林运动员打造的高端操作系统 — 活动、俱乐部、信仰与社区由 Barakah 凝聚在一起。",
    "ssu.faq.q2": "如何举办活动？",
    "ssu.faq.a2": "打开活动，点击主持按钮，选择运动、时间、场地和人数。邀请和聊天会自动创建。",
    "ssu.faq.q3": "邀请和加入如何运作？",
    "ssu.faq.a3": "您可以分享活动链接、二维码，或直接邀请好友。当活动需要时，主持人可以批准申请。",
    "ssu.faq.q4": "什么是 Barakah 模式？",
    "ssu.faq.a4": "Barakah 模式让界面更平静，尊重礼拜时间，并呈现如念词、主麻提示和斋月光辉等伊斯兰氛围。",
    "ssu.faq.q5": "如何更改通知？",
    "ssu.faq.a5": "设置 → 通知。您可以测试真实的推送、设置安静时段，并按类别调整提醒。",
    "ssu.faq.q6": "如何导出我的数据？",
    "ssu.faq.a6": "设置 → 数据 → 导出我的数据。您将下载包含个人资料、活动、通知、拉黑和举报的完整 JSON 存档。",
    "ssu.faq.q7": "如何删除我的账户？",
    "ssu.faq.a7": "设置 → 数据 → 删除账户。删除将在 30 天宽限期后生效 — 在此期间您可以随时取消。",
    "ssu.faq.q8": "我发现了 bug 或有反馈。如何联系你们？",
    "ssu.faq.a8": "发送邮件至 support@ilwirsports.app，我们会在两个工作日内回复。",
    "ssu.contact.aboutPrefix": "关于订单 ",
    "ssu.contact.refundPrefix": "订单退款申请 ",
    "ssu.contact.aboutSuffix": "您的第一条消息会带上此编号，以便我们确认您所指的订单。",
    "ssu.contact.refundSuffix": "告诉我们原因，我们的团队会进行审核 — 退款由人工处理，而非自动。",
    "ssu.contact.prefillAbout": "关于订单 {ref}：",
    "ssu.contact.prefillRefund": "订单退款申请 {ref}：",
  },
} as const;
