# Discount Messaging Audit & Owner Phrasing Options (S-C04 / A8)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Status**: Complete Audit — Awaiting Owner Copy Decision.

---

## 1. The Core Conflict

* **Observed Copy**:
  In `src/components/store/Cart.tsx:609`, when `savedCents <= 0` or non-member tier is active, the cart displays:
  > `"Unlock 5–10% off · upgrade"`
* **The Mathematical & Psychological Friction**:
  * A new buyer or first-purchase guest frequently receives **10% off** via welcome promotion or first-purchase code (`WELCOME10`).
  * If the cart tells them to pay for a membership upgrade to get "5–10% off", the customer sees that Pro gives only 5% (worse than their welcome code) and Elite gives 10% (identical to their free welcome code).
  * This undermines the perceived value of paid membership unless the copy makes it explicit that membership discount applies to **every future order** and includes perks like **free shipping**.

---

## 2. Render Sites Across Codebase

1. `src/components/store/Cart.tsx:609`:
   ```tsx
   <Link to="/membership" data-testid="cart-member-unlock" ...>
     <span>{t("store.cart.memberPrice")}</span>
     <span>{t("store.cart.unlockMemberPrice")}</span>
   </Link>
   ```
2. `src/components/membership/MemberPrice.tsx:33`:
   Renders member pricing comparisons against non-member retail prices.
3. `src/lib/store-pricing.ts:12-38`:
   Authoritative calculation: `elite` -> 10% + free shipping (`eliteGetsFreeShipping`), `pro` -> 5%, `plus`/`free` -> 0%.

---

## 3. Current i18n Translations Across All 7 Locales

File: `src/lib/i18n.tsx:6115` (`store.cart.unlockMemberPrice`)

| Locale Code | Language | Current Rendered Text |
|---|---|---|
| `en` | English | `Unlock 5–10% off · upgrade` |
| `ms` | Bahasa Melayu | `Buka diskaun 5–10% · naik taraf` |
| `ar` | Arabic | `افتح خصم 5–10٪ · قم بالترقية` |
| `id` | Bahasa Indonesia | `Buka diskon 5–10% · tingkatkan` |
| `tr` | Turkish | `%5–10 indirim aç · yükselt` |
| `ur` | Urdu | `5–10٪ رعایت ان لاک · اپ گریڈ کریں` |
| `fr` | French | `Débloquez -5 à -10 % · passez au niveau supérieur` |

---

## 4. Concrete Options for the Owner

The copy decision belongs to the owner; below are the three concrete, fully-localized options ready for selection:

### Option A: Emphasize Ongoing Indefinite Savings ("Every Order")
*Resolves confusion by contrasting the one-off 10% welcome coupon with lifetime savings.*
- **English (`en`)**: `"Member savings: 5–10% off every order · Join Pro or Elite"`
- **Malay (`ms`)**: `"Penjimatan ahli: Diskaun 5–10% setiap pesanan · Sertai Pro atau Elite"`
- **Arabic (`ar`)**: `"خصومات الأعضاء: 5–10٪ على كل طلب · انضم إلى برو أو إيليت"`
- **Indonesian (`id`)**: `"Hemat anggota: Diskon 5–10% setiap pesanan · Gabung Pro atau Elite"`
- **Turkish (`tr`)**: `"Üye avantajı: Her siparişte %5–10 indirim · Pro veya Elite'e katıl"`
- **Urdu (`ur`)**: `"ممبر کی بچت: ہر آرڈر پر 5–10٪ رعایت · پرو یا ایلیٹ میں شامل ہوں"`
- **French (`fr`)**: `"Avantage membre : -5 à -10 % sur chaque commande · Rejoignez Pro ou Elite"`

### Option B: Highlight Elite Free Shipping & Maximum Value
*Focuses on the high-value free shipping tier perk rather than conflicting percentage numbers.*
- **English (`en`)**: `"Up to 10% off + free shipping with Elite · Learn more"`
- **Malay (`ms`)**: `"Sehingga 10% diskaun + penghantaran percuma dengan Elite · Ketahui lanjut"`
- **Arabic (`ar`)**: `"خصم حتى 10٪ + شحن مجاني مع إيليت · معرفة المزيد"`
- **Indonesian (`id`)**: `"Hingga 10% diskon + gratis ongkir dengan Elite · Pelajari lebih lanjut"`
- **Turkish (`tr`)**: `"Elite ile %10'a varan indirim + ücretsiz kargo · Daha fazla bilgi"`
- **Urdu (`ur`)**: `"ایلیٹ کے ساتھ 10٪ تک رعایت + مفت شپنگ · مزید جانیں"`
- **French (`fr`)**: `"Jusqu'à -10 % + livraison gratuite avec Elite · En savoir plus"`

### Option C: Conditional Dynamic Teaser (Code-driven)
*Adapts dynamically based on whether a promo discount is already active in cart.*
- When promo code is applied: `"Keep saving on future orders · Upgrade to Elite"`
- When no promo is applied: `"Unlock 5–10% member pricing · Upgrade"`
