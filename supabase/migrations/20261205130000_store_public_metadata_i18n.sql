-- ILWIR — public catalogue metadata: expose DB-authored i18n blobs + digital fact keys
--
-- The PDP reader localizes authored content from metadata.description_i18n /
-- faq_i18n / pillars_i18n (English fallback) and computes digital fact chips
-- from metadata.dua_count / page_count / levels / asset_format. The public
-- boundary function stripped all of these, so non-English PDPs could never
-- receive the translations through store_public_products.
--
-- This migration:
--   1. extends store_public_product_metadata with the digital fact keys and
--      three strictly-validated i18n object keys, and
--   2. backfills the i18n blobs for the duas product (idempotent jsonb merge).

begin;

create or replace function public.store_public_product_metadata(raw jsonb, kind text)
returns jsonb
language sql
immutable
parallel safe
set search_path = pg_catalog
as $fn$
  select
    coalesce((
      select jsonb_object_agg(entry.key, entry.value)
      from jsonb_each(case when jsonb_typeof(raw) = 'object' then raw else '{}'::jsonb end) as entry
      join (values
        ('benefits', 'array'), ('seo_keywords', 'array'), ('levels', 'array'),
        ('limited', 'boolean'), ('identifier_exists', 'boolean'),
        ('seo_title', 'string'), ('seo_description', 'string'),
        ('product_type', 'string'), ('category', 'string'),
        ('campaign', 'string'), ('material', 'string'),
        ('size_system', 'string'), ('size_type', 'string'),
        ('gtin', 'string'), ('mpn', 'string'), ('shipping', 'string'),
        ('google_product_category', 'string'), ('gender', 'string'),
        ('age_group', 'string'), ('availability_date', 'string'),
        ('asset_format', 'string'),
        ('dua_count', 'number'), ('page_count', 'number')
      ) as allowed(key, jtype)
        on allowed.key = entry.key
       and allowed.jtype = jsonb_typeof(entry.value)
      where allowed.jtype <> 'array' or not exists (
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(entry.value) = 'array' then entry.value else '[]'::jsonb end
        ) as item(value)
        where jsonb_typeof(item.value) <> 'string'
      )
    ), '{}'::jsonb)
    ||
    case
      when jsonb_typeof(raw -> 'description_i18n') = 'object'
       and not exists (
         select 1 from jsonb_each(raw -> 'description_i18n') as e(value_key, value)
         where jsonb_typeof(e.value) <> 'string'
       )
      then jsonb_build_object('description_i18n', raw -> 'description_i18n')
      else '{}'::jsonb
    end
    ||
    case
      when jsonb_typeof(raw -> 'pillars_i18n') = 'object'
       and not exists (
         select 1
           from jsonb_each(raw -> 'pillars_i18n') as e1(value_key, value)
          where jsonb_typeof(e1.value) <> 'object'
             or exists (
               select 1
                 from jsonb_each(case when jsonb_typeof(e1.value) = 'object' then e1.value else '{}'::jsonb end) as e2(value_key, value)
                 where jsonb_typeof(e2.value) <> 'string'
             )
       )
      then jsonb_build_object('pillars_i18n', raw -> 'pillars_i18n')
      else '{}'::jsonb
    end
    ||
    case
      when jsonb_typeof(raw -> 'faq_i18n') = 'object'
       and not exists (
         select 1
           from jsonb_each(raw -> 'faq_i18n') as e1(value_key, value)
          where jsonb_typeof(e1.value) <> 'array'
             or exists (
               select 1
                 from jsonb_array_elements(case when jsonb_typeof(e1.value) = 'array' then e1.value else '[]'::jsonb end) as item(value)
                 where jsonb_typeof(item.value) <> 'object'
                    or coalesce(jsonb_typeof(item.value -> 'q'), '') <> 'string'
                    or coalesce(jsonb_typeof(item.value -> 'a'), '') <> 'string'
             )
       )
      then jsonb_build_object('faq_i18n', raw -> 'faq_i18n')
      else '{}'::jsonb
    end
    ||
    case
      when jsonb_typeof(raw -> 'size_chart') = 'object'
       and jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
       and jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
       and not exists (
         select 1 from jsonb_array_elements(
           case when jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
             then raw -> 'size_chart' -> 'headers' else '[]'::jsonb end
         ) as header(value) where jsonb_typeof(header.value) <> 'string'
       )
       and not exists (
         select 1 from jsonb_array_elements(
           case when jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
             then raw -> 'size_chart' -> 'rows' else '[]'::jsonb end
         ) as chart_row(value)
         where jsonb_typeof(chart_row.value) <> 'array' or exists (
           select 1 from jsonb_array_elements(
             case when jsonb_typeof(chart_row.value) = 'array' then chart_row.value else '[]'::jsonb end
           ) as cell(value) where jsonb_typeof(cell.value) not in ('string', 'number')
         )
       )
      then jsonb_build_object('size_chart',
        jsonb_strip_nulls(jsonb_build_object(
          'headers', raw -> 'size_chart' -> 'headers',
          'rows',    raw -> 'size_chart' -> 'rows',
          'title',   case when jsonb_typeof(raw -> 'size_chart' -> 'title') = 'string'
                          then raw -> 'size_chart' -> 'title' end,
          'note',    case when jsonb_typeof(raw -> 'size_chart' -> 'note') = 'string'
                          then raw -> 'size_chart' -> 'note' end)))
      else '{}'::jsonb
    end
    ||
    case
      when kind = 'power_up' and jsonb_typeof(raw -> 'power_up') = 'object'
      then jsonb_build_object('power_up', coalesce((
        select jsonb_object_agg(entry.key, entry.value)
        from jsonb_each(raw -> 'power_up') as entry
        where entry.key in ('multiplier', 'duration_hours')
          and jsonb_typeof(entry.value) = 'number'
      ), '{}'::jsonb))
      else '{}'::jsonb
    end
$fn$;

-- Backfill the duas product's authored translations (idempotent top-level merge).
update public.products
   set metadata = metadata || '{"description_i18n": {"ms": "Bantu kanak-kanak dan golongan baharu menghafal 25 doa Al-Quran—satu kejayaan kecil pada satu masa. Buku memori digital 30 halaman PERCUMA ini mengandungi teks Arab bertashkeel, sebutan Easy Read yang mesra pemula, makna bahasa Inggeris yang mudah difahami kanak-kanak, dan rujukan ayat Al-Quran. Ikuti lima tahap pembelajaran berperingkat (Starter, Growing, Strong, Challenge, Master), dan amalkan misi memori 3-2-1 yang ringkas: baca kuat tiga kali, tutup dan ingat semula dua kali, kemudian terangkan maknanya sekali. Jejak ulang kaji berkala dan sijil penyempurnaan menyokong pembelajaran yang konsisten. Sesuai untuk keluarga, pembelajaran di rumah dan guru. PDF digital sahaja; tiada barang fizikal atau penghantaran. Easy Read ialah jambatan, bukan pengganti sebutan Arab yang betul atau tajwid; dengarkan bacaan yang sahih atau belajar dengan guru.", "ar": "ساعدوا الأطفال والمبتدئين على حفظ 25 دعاءً قرآنيًا — خطوة صغيرة في كل مرة. يتضمن هذا الكتاب الرقمي المجاني من 30 صفحة النص العربي بالتشكيل، ونطق Easy Read للمبتدئين، ومعاني إنجليزية مبسطة للأطفال، ومراجع الآيات القرآنية. اتبعوا خمسة مستويات تدريجية (Starter، Growing، Strong، Challenge، Master)، وتدرّبوا بمهمة الحفظ 3-2-1: اقرأ بصوت عالٍ ثلاث مرات، ثم غطِّ النص واسترجع مرتين، ثم اشرح المعنى مرة واحدة. يدعم مسار المراجعة المتباعدة وشهادة الإتمام التعلّم المنتظم. مثالي للعائلات والتعلّم المنزلي والمعلّمين. ملف PDF رقمي فقط؛ لا منتج مادي ولا شحن. Easy Read وسيلة مساعدة وليس بديلًا عن النطق العربي الصحيح أو التجويد؛ استمعوا إلى تلاوة موثوقة أو تعلّموا على يد معلّم.", "id": "Bantu anak-anak dan pemula menghafal 25 doa Al-Qur''an—satu langkah kecil setiap kali. Buku memori digital 30 halaman GRATIS ini berisi teks Arab bertasykil, pelafalan Easy Read yang ramah pemula, makna bahasa Inggris yang mudah dipahami anak, dan rujukan ayat Al-Qur''an. Ikuti lima tingkat belajar bertahap (Starter, Growing, Strong, Challenge, Master), dan latih misi memori 3-2-1 yang sederhana: baca dengan suara keras tiga kali, tutup dan ingat kembali dua kali, lalu jelaskan maknanya sekali. Jalur pengulangan berkala dan sertifikat penyelesaian mendukung belajar yang konsisten. Ideal untuk keluarga, belajar di rumah, dan guru. Hanya PDF digital; tanpa barang fisik atau pengiriman. Easy Read adalah jembatan, bukan pengganti pelafalan Arab yang benar atau tajwid; dengarkan bacaan yang tepercaya atau belajar dari seorang guru.", "tr": "Çocukların ve yeni başlayanların 25 Kur''an duasını ezberlemesine yardımcı olun — her seferinde küçük bir adım. Bu ÜCRETSİZ 30 sayfalık dijital hafıza kitabı; harekeli Arapça metin, yeni başlayanlara uygun Easy Read okunuşu, çocukların anlayacağı İngilizce anlamlar ve Kur''an ayeti kaynakçaları içerir. Beş aşamalı öğrenme seviyesini (Starter, Growing, Strong, Challenge, Master) izleyin ve basit 3-2-1 hafıza görevini uygulayın: üç kez sesli okuyun, kapatıp iki kez hatırlayın, ardından anlamını bir kez açıklayın. Aralıklı tekrar takibi ve tamamlama sertifikası düzenli öğrenmeyi destekler. Aileler, evde eğitim ve öğretmenler için idealdir. Yalnızca dijital PDF; fiziksel ürün veya kargo yoktur. Easy Read bir köprüdür; doğru Arapça telaffuzun veya tecvidin yerini tutmaz; güvenilir bir kıraat dinleyin veya bir öğretmenden öğrenin.", "ur": "بچوں اور ابتدائی طلبہ کی مدد کریں کہ وہ 25 قرآنی دعائیں یاد کریں — ایک وقت میں ایک چھوٹی کامیابی۔ یہ مفت 30 صفحات کی ڈیجیٹل یادداشت کی کتاب عربی متن مع اعراب، ابتدائیوں کے لیے آسان Easy Read تلفظ، بچوں کے لیے سادہ انگریزی معانی اور قرآنی آیات کے حوالے فراہم کرتی ہے۔ سیکھنے کے پانچ تدریجی درجات (Starter، Growing، Strong، Challenge، Master) پر چلیں اور آسان 3-2-1 میموری مشن پر عمل کریں: تین بار بلند آواز سے پڑھیں، چھپا کر دو بار دہرائیں، پھر ایک بار معنی بیان کریں۔ وقفے وقفے سے نظرثانی اور تکمیل کا سرٹیفیکیٹ مسلسل سیکھنے میں مدد دیتے ہیں۔ خاندانوں، گھر پر تعلیم اور اساتذہ کے لیے بہترین۔ صرف ڈیجیٹل PDF؛ کوئی جسمانی شے یا ترسیل نہیں۔ Easy Read ایک پل ہے، درست عربی تلفظ یا تجوید کا متبادل نہیں؛ معتبر تلاوت سنیں یا کسی استاد سے سیکھیں۔", "fr": "Aidez les enfants et les débutants à mémoriser 25 dou''as coraniques — une petite victoire à la fois. Ce livre de mémorisation numérique GRATUIT de 30 pages comprend l''arabe avec tachkil, la prononciation Easy Read adaptée aux débutants, des significations en anglais accessibles aux enfants et les références des versets coraniques. Suivez cinq niveaux d''apprentissage progressifs (Starter, Growing, Strong, Challenge, Master) et pratiquez la simple mission mémoire 3-2-1 : lisez à voix haute trois fois, cachez et récitez deux fois, puis expliquez le sens une fois. Un parcours de révision espacée et un certificat de réussite soutiennent un apprentissage régulier. Idéal pour les familles, l''apprentissage à la maison et les enseignants. PDF numérique uniquement ; aucun article physique ni livraison. Easy Read est une passerelle, pas un substitut à une prononciation arabe correcte ou au tajwid ; écoutez une récitation fiable ou apprenez auprès d''un enseignant.", "zh": "帮助孩子和初学者背诵25段《古兰经》祈祷文——每次一个小进步。这本免费的30页数字记忆手册包含带音符的阿拉伯语原文、适合初学者的 Easy Read 拼读、儿童易懂的英文释义以及《古兰经》经文出处。按照五个渐进学习级别（Starter、Growing、Strong、Challenge、Master）学习，并练习简单的 3-2-1 记忆任务：大声朗读三遍，遮盖回忆两遍，然后解释含义一遍。间隔复习路径和结业证书支持稳步学习。非常适合家庭、居家学习和教师使用。仅提供数字 PDF；无实体商品或邮寄。Easy Read 是桥梁，不能替代正确的阿拉伯语发音或诵读规则（tajweed）；请聆听可靠的诵读或跟随老师学习。"}, "faq_i18n": {"ms": [{"q": "Apa yang akan saya terima?", "a": "PDF 30 halaman percuma yang boleh dimuat turun, mengandungi 25 doa Al-Quran, lima tahap pembelajaran, panduan sebutan yang mudah, makna ringkas, pelan ulang kaji dan sijil penyempurnaan."}, {"q": "Sesuaikah ini untuk pemula yang tidak boleh membaca Arab?", "a": "Ya. Buku ini mengandungi teks Arab bertashkeel, transliterasi Easy Read dan makna bahasa Inggeris yang mesra kanak-kanak. Transliterasi tidak dapat menggantikan mendengar bacaan Arab yang betul atau belajar dengan guru."}, {"q": "Adakah ini buku bercetak?", "a": "Tidak. Ini ialah muat turun PDF digital; tiada apa yang dihantar."}, {"q": "Bagaimanakah lima tahap ini berfungsi?", "a": "Starter mengandungi Doa 1–5; Growing 6–10; Strong 11–16; Challenge 17–22; Master 23–25. Tahap ini menunjukkan kesukaran hafalan, bukan kepentingan rohani doa tersebut."}, {"q": "Apakah Misi Memori 3-2-1?", "a": "Baca dan dengar tiga kali, tutup dan ingat semula dua kali, kemudian terangkan maknanya sekali. Ulang doa itu esok, tiga hari kemudian, seminggu kemudian dan dua minggu kemudian."}, {"q": "Adakah PDF ini mengandungi trek audio?", "a": "Tiada trek audio yang boleh dimuat turun disertakan. Buku ini menyediakan pautan QR untuk mendengar atau menyemak ayat melalui rujukan bacaan."}], "id": [{"q": "Apa yang akan saya terima?", "a": "PDF 30 halaman gratis yang dapat diunduh, berisi 25 doa Al-Qur''an, lima tingkat belajar, panduan pelafalan mudah, makna sederhana, rencana pengulangan, dan sertifikat penyelesaian."}, {"q": "Apakah ini cocok untuk pemula yang tidak bisa membaca bahasa Arab?", "a": "Ya. Buku ini berisi teks Arab dengan tasykil, transliterasi Easy Read, dan makna bahasa Inggris yang ramah anak. Transliterasi tidak dapat menggantikan mendengarkan bacaan Arab yang benar atau belajar dari guru."}, {"q": "Apakah ini buku cetak?", "a": "Bukan. Ini adalah unduhan PDF digital; tidak ada yang dikirim."}, {"q": "Bagaimana cara kerja lima tingkat ini?", "a": "Starter berisi Doa 1–5; Growing 6–10; Strong 11–16; Challenge 17–22; Master 23–25. Tingkat ini menunjukkan tingkat kesulitan hafalan, bukan kepentingan spiritual doa-doa tersebut."}, {"q": "Apa itu Misi Memori 3-2-1?", "a": "Baca dan dengarkan tiga kali, tutup dan ingat kembali dua kali, lalu jelaskan maknanya sekali. Ulangi doa itu besok, tiga hari lagi, seminggu lagi, dan dua minggu lagi."}, {"q": "Apakah PDF ini menyertakan trek audio?", "a": "Tidak ada trek audio yang dapat diunduh. Buku ini menyediakan tautan QR untuk mendengarkan atau memeriksa ayat melalui referensi bacaan."}], "ar": [{"q": "ماذا سأحصل عليه؟", "a": "ملف PDF مجاني قابل للتنزيل من 30 صفحة يضم 25 دعاءً قرآنيًا وخمسة مستويات تعلّم وإرشادات نطق مبسّطة ومعانٍ بسيطة وخطة مراجعة وشهادة إتمام."}, {"q": "هل هذا مناسب للمبتدئين الذين لا يقرأون العربية؟", "a": "نعم. يتضمّن الكتاب النص العربي بالتشكيل ونقلًا صوتيًا بطريقة Easy Read ومعاني إنجليزية مناسبة للأطفال. ولا يغني النقل الصوتي عن الاستماع إلى تلاوة عربية صحيحة أو التعلّم على يد معلّم."}, {"q": "هل هذا كتاب مطبوع؟", "a": "لا. هو ملف PDF رقمي للتنزيل؛ لا يُشحن أي شيء."}, {"q": "كيف تعمل المستويات الخمسة؟", "a": "يضم Starter الأدعية 1–5، وGrowing الأدعية 6–10، وStrong الأدعية 11–16، وChallenge الأدعية 17–22، وMaster الأدعية 23–25. وهي تعبّر عن صعوبة الحفظ فقط، وليست مقياسًا للمكانة الروحية للأدعية."}, {"q": "ما مهمة الحفظ 3-2-1؟", "a": "اقرأ واستمع ثلاث مرات، ثم غطِّ النص واسترجع مرتين، ثم اشرح المعنى مرة واحدة. راجع الدعاء غدًا، وبعد ثلاثة أيام، وبعد أسبوع، وبعد أسبوعين."}, {"q": "هل يتضمّن ملف PDF مقطعات صوتية؟", "a": "لا توجد مقطعات صوتية قابلة للتنزيل. يوفّر الكتاب روابط QR للاستماع إلى الآيات أو مراجعتها عبر مصدر للتلاوة."}], "ur": [{"q": "مجھے کیا ملے گا؟", "a": "ایک مفت اور ڈاؤن لوڈ کے قابل 30 صفحات کی PDF جس میں 25 قرآنی دعائیں، سیکھنے کے پانچ درجے، آسان تلفظ کی رہنمائی، سادہ معانی، نظرثانی کا منصوبہ اور تکمیل کا سرٹیفیکیٹ شامل ہے۔"}, {"q": "کیا یہ ان ابتدائیوں کے لیے موزوں ہے جو عربی نہیں پڑھ سکتے؟", "a": "جی ہاں۔ اس کتاب میں عربی متن مع اعراب، Easy Read نقل حرفی اور بچوں کے لیے سادہ انگریزی معانی شامل ہیں۔ بالکل نقل حرفی درست عربی تلاوت سننے یا استاد سے سیکھنے کا بدل نہیں بن سکتی۔"}, {"q": "کیا یہ چھپی ہوئی کتاب ہے؟", "a": "نہیں۔ یہ ایک ڈیجیٹل PDF ڈاؤن لوڈ ہے؛ کوئی چیز بھی نہیں بھیجی جاتی۔"}, {"q": "پانچ درجے کس طرح کام کرتے ہیں؟", "a": "Starter میں دعائیں 1–5 ہیں؛ Growing میں 6–10؛ Strong میں 11–16؛ Challenge میں 17–22؛ Master میں 23–25۔ یہ درجے صرف یاد کرنے کی آسانی یا مشکل بتاتے ہیں، دعاؤں کی روحانی اہمیت نہیں۔"}, {"q": "3-2-1 میموری مشن کیا ہے؟", "a": "تین بار پڑھیں اور سنیں، چھپا کر دو بار یاد کریں، پھر ایک بار معنی بیان کریں۔ دعا کو کل، تین دن بعد، ایک ہفتے بعد اور دو ہفتے بعد دوبارہ پڑھیں۔"}, {"q": "کیا PDF میں آڈیو ٹریکس شامل ہیں؟", "a": "کوئی ڈاؤن لوڈ کے قابل آڈیو ٹریکس شامل نہیں ہیں۔ کتاب میں آیات سننے یا تلاوت کے حوالے سے جانچنے کے لیے QR لنکس دیے گئے ہیں۔"}], "tr": [{"q": "Neler elde edeceğim?", "a": "25 Kur''an duası, beş öğrenme seviyesi, kolay telaffuz rehberi, basit anlamlar, tekrar planı ve tamamlama sertifikası içeren ücretsiz, indirilebilir 30 sayfalık bir PDF."}, {"q": "Arapça okuyamayan yeni başlayanlar için uygun mu?", "a": "Evet. Kitap harekeli Arapça metin, Easy Read transliterasyonu ve çocuklara uygun İngilizce anlamlar içerir. Transliterasyon, doğru Arapça kıraati dinlemenin veya bir öğretmenden öğrenmenin yerini tutmaz."}, {"q": "Bu basilı bir kitap mı?", "a": "Hayır. Dijital bir PDF indirmesidir; hiçbir şey kargolanmaz."}, {"q": "Beş seviye nasıl işliyor?", "a": "Starter, Dualar 1–5; Growing 6–10; Strong 11–16; Challenge 17–22; Master 23–25 içerir. Bu seviyeler ezberleme zorluğunu gösterir, duaların manevi önemini değil."}, {"q": "3-2-1 Hafıza Görevi nedir?", "a": "Üç kez okuyun ve dinleyin, kapatıp iki kez hatırlayın, ardından anlamını bir kez açıklayın. Duayı yarın, üç gün sonra, bir hafta sonra ve iki hafta sonra tekrar gözden geçirin."}, {"q": "PDF ses kayıtları içeriyor mu?", "a": "İndirilebilir ses kaydı dahil değildir. Kitap, ayetleri dinlemek veya bir kıraat referansı aracılığıyla kontrol etmek için QR bağlantıları sunar."}], "fr": [{"q": "Que vais-je recevoir ?", "a": "Un PDF gratuit et téléchargeable de 30 pages contenant 25 dou''as coraniques, cinq niveaux d''apprentissage, un guide de prononciation facile, des significations simples, un plan de révision et un certificat de réussite."}, {"q": "Convient-il aux débutants qui ne savent pas lire l''arabe ?", "a": "Oui. Le livre comprend l''arabe avec tachkil, la translittération Easy Read et des significations en anglais adaptées aux enfants. La translittération ne remplace pas l''écoute d''une récitation arabe correcte ni l''apprentissage auprès d''un enseignant."}, {"q": "Est-ce un livre imprimé ?", "a": "Non. Il s''agit d''un téléchargement PDF numérique ; rien n''est expédié."}, {"q": "Comment fonctionnent les cinq niveaux ?", "a": "Starter couvre les dou''as 1–5 ; Growing 6–10 ; Strong 11–16 ; Challenge 17–22 ; Master 23–25. Ils indiquent la difficulté de mémorisation, pas l''importance spirituelle des dou''as."}, {"q": "Qu''est-ce que la mission mémoire 3-2-1 ?", "a": "Lisez et écoutez trois fois, cachez et récitez deux fois, puis expliquez le sens une fois. Revenez sur la dou''a demain, dans trois jours, dans une semaine et dans deux semaines."}, {"q": "Le PDF inclut-il des pistes audio ?", "a": "Aucune piste audio téléchargeable n''est incluse. Le livre fournit des liens QR pour écouter ou vérifier les versets via une référence de récitation."}], "zh": [{"q": "我将收到什么？", "a": "一份可免费下载的 30 页 PDF，包含 25 段《古兰经》祈祷文、五个学习级别、简易发音指南、简明释义、复习计划和结业证书。"}, {"q": "这适合不会读阿拉伯语的初学者吗？", "a": "适合。本书包含带音符的阿拉伯语原文、Easy Read 拼读和儿童易懂的英文释义。拼读不能替代聆听正确的阿拉伯语诵读或跟随老师学习。"}, {"q": "这是纸质书吗？", "a": "不是。这是一份数字 PDF 下载文件；不邮寄任何实物。"}, {"q": "五个级别是如何划分的？", "a": "Starter 包含祈祷文 1–5；Growing 为 6–10；Strong 为 11–16；Challenge 为 17–22；Master 为 23–25。这些级别表示背诵难度，而非祈祷文的精神重要性。"}, {"q": "什么是 3-2-1 记忆任务？", "a": "朗读并聆听三遍，遮盖回忆两遍，然后解释含义一遍。在明天、三天后、一周后和两周后重温该祈祷文。"}, {"q": "PDF 包含音频吗？", "a": "不包含可下载的音频。本书提供二维码链接，可通过诵读参考收听或核对经文。"}]}, "pillars_i18n": {"ms": {"ikhlas": "Pelajari makna setiap doa dan panjatkan doa dengan niat yang ikhlas.", "iman": "Bina hubungan dengan Allah melalui doa Al-Quran dan makna yang dihayati.", "leadership": "Kanak-kanak berlatih mengingat secara berdikari, membuat renungan dan rutin pembelajaran yang konsisten.", "respect": "Mengandungi doa untuk ibu bapa, orang beriman, keampunan dan kebaikan terhadap orang lain.", "workrate": "Gunakan misi memori 3-2-1 dan ulang kaji berkala untuk membina tabiat yang sabar dan konsisten."}, "ar": {"ikhlas": "تعلّم معنى كل دعاء وادعُ الله بنية خالصة.", "iman": "عزّز صلتك بالله من خلال الأدعية القرآنية ومعانيها المتأمّلة.", "leadership": "يتدرّب الأطفال على الاسترجاع المستقل والتأمّل وروتين تعلّم منتظم.", "respect": "يتضمّن أدعية للوالدين والمؤمنين والمغفرة واللطف بالآخرين.", "workrate": "استخدم مهمة الحفظ 3-2-1 والمراجعات المتباعدة لبناء عادات صبورة وثابتة."}, "id": {"ikhlas": "Pelajari makna setiap doa dan panjatkan doa dengan niat yang tulus.", "iman": "Bangun hubungan dengan Allah melalui doa-doa Al-Qur''an dan makna yang direnungkan.", "leadership": "Anak-anak berlatih mengingat secara mandiri, merenung, dan menjaga rutinitas belajar yang konsisten.", "respect": "Berisi doa untuk orang tua, orang beriman, ampunan, dan kebaikan kepada sesama.", "workrate": "Gunakan misi memori 3-2-1 dan pengulangan berkala untuk membangun kebiasaan yang sabar dan konsisten."}, "tr": {"ikhlas": "Her duanın anlamını öğrenin ve duayı samimi bir niyetle yapın.", "iman": "Kur''an duaları ve üzerinde düşünülmüş anlamları aracılığıyla Allah ile bağınızı güçlendirin.", "leadership": "Çocuklar bağımsız hatırlama, düşünme ve tutarlı bir öğrenme rutini uygular.", "respect": "Ebeveynler, müminler, bağışlanma ve başkalarına nezaket için dualar içerir.", "workrate": "Sabırlı ve istikrarlı alışkanlıklar oluşturmak için 3-2-1 hafıza görevini ve aralıklı tekrarları kullanın."}, "ur": {"ikhlas": "ہر دعا کا معنی سیکھیں اور خالص نیت سے دعا مانگیں۔", "iman": "قرآنی دعاؤں اور غور و فکر کیے گئے معانی کے ذریعے اللہ سے اپنا تعلق مضبوط کریں۔", "leadership": "بچے خود مختار طور پر یاد کرنے، غور و فکر اور مسلسل سیکھنے کے معمول کی مشق کرتے ہیں۔", "respect": "اس میں والدین، مؤمنین، معافی اور دوسروں کے ساتھ نیک سلوک کی دعائیں شامل ہیں۔", "workrate": "صبر آمیز اور مستحکم عادات قائم کرنے کے لیے 3-2-1 میموری مشن اور وقفے وقفے سے نظرثانی استعمال کریں۔"}, "fr": {"ikhlas": "Apprenez le sens de chaque dou''a et formulez l''invocation avec une intention sincère.", "iman": "Nourrissez votre lien avec Allah grâce aux invocations coraniques et à leurs significations méditées.", "leadership": "Les enfants pratiquent le rappel autonome, la réflexion et une routine d''apprentissage régulière.", "respect": "Comprend des dou''as pour les parents, les croyants, le pardon et la bienveillance envers autrui.", "workrate": "Utilisez la mission mémoire 3-2-1 et les révisions espacées pour bâtir des habitudes patientes et régulières."}, "zh": {"ikhlas": "理解每段祈祷文的含义，并以真诚的意念进行祈祷。", "iman": "通过《古兰经》祈祷文及其深思的含义，培养与安拉的联结。", "leadership": "孩子们练习独立回忆、反思，并养成稳定的学习习惯。", "respect": "包含为父母、信士、宽恕以及善待他人的祈祷文。", "workrate": "运用 3-2-1 记忆任务和间隔复习，培养耐心而稳定的习惯。"}}}'::jsonb
 where slug = '25-quranic-duas-for-kids-easy-to-master';

commit;
