import io

def patch(path, replacements):
    with io.open(path, "r", encoding="utf-8", newline="") as f:
        src = f.read()
    for old, new in replacements:
        n = src.count(old)
        if n != 1:
            raise SystemExit(f"{path}: expected 1 match, got {n}: {old[:70]}")
        src = src.replace(old, new)
    with io.open(path, "w", encoding="utf-8", newline="") as f:
        f.write(src)

patch("src/routes/_tabs.store.tsx", [(
    "  loader: () => {\n    const read = fetchLiveStorefrontHome().catch(() => null);\n",
    "  loader: () => {\n"
    "    // Warm the cheap crawlable list alongside the visitor projection: head()\n"
    "    // only needs it when the projection misses, and starting it here runs the\n"
    "    // two deadlines in parallel instead of stacking 1.5 s + 0.9 s.\n"
    "    if (typeof window === \"undefined\") void crawlableProducts();\n"
    "    const read = fetchLiveStorefrontHome().catch(() => null);\n",
)])

locales = [
    ("\"sd.join.openPaid\": \"Upload your payment receipt to join automatically.\"",
     "\"sd.join.openPaid\": \"Join now — then pay and upload your receipt.\""),
    ("\"sd.join.openPaid\": \"Muat naik resit pembayaran anda untuk menyertai secara automatik.\"",
     "\"sd.join.openPaid\": \"Sertai sekarang — kemudian bayar dan muat naik resit anda.\""),
    ("\"sd.join.openPaid\": \"ارفع إيصال الدفع للانضمام تلقائيًا.\"",
     "\"sd.join.openPaid\": \"انضم الآن — ثم ادفع وارفع الإيصال.\""),
    ("\"sd.join.openPaid\": \"Unggah bukti pembayaran untuk bergabung otomatis.\"",
     "\"sd.join.openPaid\": \"Gabung sekarang — lalu bayar dan unggah bukti pembayaran.\""),
    ("\"sd.join.openPaid\": \"Otomatik katılmak için ödeme dekontunuzu yükleyin.\"",
     "\"sd.join.openPaid\": \"Şimdi katıl — ardından öde ve dekontunu yükle.\""),
    ("\"sd.join.openPaid\": \"خودکار طور پر شامل ہونے کے لیے ادائیگی کی رسید اپ لوڈ کریں۔\"",
     "\"sd.join.openPaid\": \"ابھی شامل ہوں — پھر ادائیگی کریں اور رسید اپ لوڈ کریں۔\""),
    ("\"sd.join.openPaid\": \"Téléversez votre reçu de paiement pour rejoindre automatiquement.\"",
     "\"sd.join.openPaid\": \"Rejoignez maintenant — puis payez et téléversez votre reçu.\""),
    ("\"sd.join.openPaid\": \"上传付款收据即可自动加入。\"",
     "\"sd.join.openPaid\": \"立即加入 — 随后付款并上传收据。\""),
]
patch("src/lib/i18n/domains/sessions-detail.ts", locales)
print("patched ok")
