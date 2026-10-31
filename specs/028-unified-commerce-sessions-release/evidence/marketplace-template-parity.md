# Marketplace Template Parity Evidence (Spec 028 T081–T082)

## 1. Overview
This document records the exact sheet, row, column, and unit parity between the official marketplace seller-centre mass-upload templates and the ILWIR SPORTS export engine (`src/lib/store/marketplace-template.ts`, `src/lib/store/template-xlsx.ts`, and `src/lib/store/parcel-export.ts`).

Official template assets:
- **TikTok Shop**: `src/assets/marketplaces/tiktok-20261024.xlsx` (source: `Tiktoksellercenter_batchupload_20261024_template.xlsx`)
- **Shopee**: `src/assets/marketplaces/shopee-2026-10-29.xlsx` (source: `Shopee_mass_upload_2026-10-29_basic_template.xlsx`)

Both binary templates are tracked under `.gitattributes` (`*.xlsx binary`).

---

## 2. TikTok Shop Template Parity

### 2.1 Sheet Structure
The official TikTok template contains 13 sheets; the ILWIR export preserves all 13 sheets and appends the `Rejected` worksheet:
1. `Template` (`sheetId="1"`, `r:id="rId1"`, target `xl/worksheets/sheet1.xml`) — main batch upload worksheet
2. `Instruction` (`sheetId="3"`, `r:id="rId2"`)
3. `Image` (`sheetId="4"`, `r:id="rId3"`)
4. `Example` (`sheetId="2"`, `r:id="rId4"`)
5. `HiddenStyle` (`sheetId="5"`, state="hidden")
6. `HiddenAttr` (`sheetId="6"`, state="hidden")
7. `SpecialProductListingType` (`sheetId="7"`, state="hidden")
8. `TemplateConfig` (`sheetId="8"`, state="hidden")
9. `Category` (`sheetId="9"`, state="hidden")
10. `Brand` (`sheetId="10"`, state="hidden")
11. `ShippingInsurance` (`sheetId="11"`, state="hidden")
12. `Condition` (`sheetId="12"`, state="hidden")
13. `Unavailable categories` (`sheetId="13"`)
14. `Rejected` (appended dynamically for refused SKUs with structured reasons)

### 2.2 Row Structure (`Template` worksheet)
- **Row 1**: Machine keys (`category`, `brand`, `product_name`, ..., `qualification/8657871234325984516`)
- **Row 2**: Template metadata (`V5.0.2`, `create_product`, `metric`, `category_v2`, etc.)
- **Row 3**: Human headers (`Category`, `Brand`, `Product name`, `Package weight(g)`, etc.)
- **Row 4**: Constraints (`Mandatory`, `Optional`, `Conditionally mandatory`)
- **Row 5**: Detailed guidance text
- **Row 6+**: Product data start row (`startRow = 6`)

### 2.3 Unit Rules
- **Package Weight**: Must be in **GRAMS** (`parcel_weight` in Row 1, `Package weight(g)` in Row 3). Output directly as integer grams from `parcel.weight_g`.
- **Dimensions**: Centimetres (`parcel_length`, `parcel_width`, `parcel_height`).

### 2.4 Column Mapping (44 Columns: `A..AR`)
| Col | Machine Key (Row 1) | Human Header (Row 3) | Data Source |
|---|---|---|---|
| A | `category` | Category | `metadata.marketplace.tiktok.category_id` / `category_code` |
| B | `brand` | Brand | `metadata.brand` / "ILWIR Sports" |
| C | `product_name` | Product name | `product.title` |
| D | `product_description` | Product description | `product.description` |
| E | `main_image` | Main image | Main public 1200px image URL |
| F..M | `image_2`..`image_9` | Image 2..Product Image 9 | Up to 8 additional 1200px image URLs |
| N | `property_name_1` | Primary variation name (theme) | "Size" / "Color" |
| O | `property_value_1` | Primary variation value (option) | `variant.size` / `variant.color` |
| P | `property_1_image` | Primary variation image 1 | Optional variation image URL |
| Q | `property_name_2` | Secondary variation name (theme) | "Color" |
| R | `property_value_2` | Secondary variation value (option) | `variant.color` |
| S | `parcel_weight` | Package weight(g) | `parcel.weight_g` (**GRAMS**) |
| T | `parcel_length` | Package length(cm) | `parcel.length_cm` (cm) |
| U | `parcel_width` | Package width(cm) | `parcel.width_cm` (cm) |
| V | `parcel_height` | Package height(cm) | `parcel.height_cm` (cm) |
| W | `delivery` | Delivery options | Delivery options |
| X | `price` | Retail Price (Local Currency) | `(price_cents / 100).toFixed(2)` (MYR) |
| Y | `quantity` | Quantity | `variant.stock` |
| Z | `seller_sku` | Seller SKU | `variant.sku` (real SKU only) |
| AA | `size_chart` | Size Chart | `metadata.size_chart` |
| AB | `cod` | Cash on delivery | `metadata.cod` / "No" |
| AC..AR | `product_property/*` | Warranty / Material / etc. | `metadata` properties |

---

## 3. Shopee Mass-Upload Template Parity

### 3.1 Sheet Structure
The official Shopee basic template contains 7 sheets; the ILWIR export preserves all 7 sheets and appends the `Rejected` worksheet:
1. `Guidance` (`sheetId="1"`, `r:id="rId1"`)
2. `Template` (`sheetId="2"`, `r:id="rId5"`, target `xl/worksheets/sheet2.xml`) — main mass upload worksheet
3. `Upload sample` (`sheetId="3"`, `r:id="rId6"`)
4. `Pre-order DTS Range` (`sheetId="4"`, `r:id="rId7"`)
5. `Size chart template list` (`sheetId="5"`, `r:id="rId8"`)
6. `HiddenShopBrand` (`sheetId="6"`, state="hidden")
7. `HiddenTax` (`sheetId="7"`, state="hidden")
8. `Rejected` (appended dynamically for refused SKUs with structured reasons)

### 3.2 Row Structure (`Template` worksheet)
- **Row 1**: Machine keys (`ps_category|0|0`, `ps_product_name|1|0`, ..., `et_title_reason|0|0`)
- **Row 2**: Hidden styling metadata row
- **Row 3**: Human headers (`Category`, `Product Name`, `Weight`, etc.)
- **Row 4**: Constraints (`Mandatory`, `Optional`)
- **Row 5**: Detailed guidance text
- **Row 6**: Input format / limits hint row (`Please input 0.00 to 100000.00 kg for product weight`, etc.)
- **Row 7+**: Product data start row (`startRow = 7`)

### 3.3 Unit Rules
- **Weight**: Must be in **KILOGRAMS** (`ps_weight|1|1` in Row 1, `Weight` in Row 3). Output via `gramsToKg(parcel.weight_g)`.
- **Dimensions**: Centimetres (`ps_length|0|1`, `ps_width|0|1`, `ps_height|0|1`).

### 3.4 Column Mapping (42 Columns: `A..AP`)
| Col | Machine Key (Row 1) | Human Header (Row 3) | Data Source |
|---|---|---|---|
| A | `ps_category|0|0` | Category | `metadata.marketplace.shopee.category_id` / `category_code` |
| B | `ps_product_name|1|0` | Product Name | `product.title` |
| C | `ps_product_description|1|0` | Product Description | `product.description` |
| D..G | `ps_maximum_purchase_quantity*` | Maximum Purchase Quantity | Limits if configured |
| H | `ps_minimum_purchase_quantity|0|0` | Minimum Purchase Quantity | 1 |
| I | `ps_sku_parent_short|0|0` | Parent SKU | `(product.slug ?? product.id).toUpperCase()` |
| J | `ps_dangerous_goods|0|0` | Dangerous Goods | "No" |
| K | `et_title_variation_integration_no` | Variation Integration No. | "" |
| L | `et_title_variation_1|0|0` | Variation Name1 | "Size" / "Color" |
| M | `et_title_option_for_variation_1` | Option for Variation 1 | `variant.size` / `variant.color` |
| N | `et_title_image_per_variation|0|3` | Image per Variation | Variation image URL |
| O | `et_title_variation_2|0|0` | Variation Name2 | "Color" |
| P | `et_title_option_for_variation_2` | Option for Variation 2 | `variant.color` |
| Q | `ps_price|1|1` | Price | `(price_cents / 100).toFixed(2)` (MYR) |
| R | `ps_stock|0|1` | Stock | `variant.stock` |
| S | `ps_sku_short|0|0` | SKU | `variant.sku` (real SKU only) |
| T | `ps_new_size_chart|0|1` | Size Chart Template | `metadata.size_chart_template` |
| U | `et_title_size_chart|0|3` | Size Chart Image | `metadata.size_chart_image` |
| V | `ps_gtin_code|0|0` | GTIN | `variant.gtin` / `metadata.gtin` |
| W | `ps_item_cover_image|0|3` | Cover image | Main public 1200px image URL |
| X..AE | `ps_item_image_1..8|0|3` | Item Image 1..8 | Up to 8 additional 1200px image URLs |
| AF | `ps_weight|1|1` | Weight | `gramsToKg(parcel.weight_g)` (**KG**) |
| AG | `ps_length|0|1` | Length | `parcel.length_cm` (cm) |
| AH | `ps_width|0|1` | Width | `parcel.width_cm` (cm) |
| AI | `ps_height|0|1` | Height | `parcel.height_cm` (cm) |
| AJ | `channel_id.2000|0|0` | Doorstep Delivery | "On" |
| AK | `channel_id.2001|0|0` | Doorstep Delivery (Sea Shipping) | "Off" |
| AL | `channel_id.2100|0|0` | Bulky Delivery | "Off" |
| AM | `channel_id.20087|0|0` | Self Collection Locker | "On" |
| AN | `channel_id.20097|0|0` | Self Collection Point | "On" |
| AO | `ps_product_pre_order_dts|0|1` | Pre-order DTS | Lead time in days |
| AP | `et_title_reason|0|0` | Fail Reason | Validation notes |

---

## 4. Verification Evidence
- Zero new runtime dependencies: uses existing `fflate` (`0.8.3`).
- Both templates unzipped, parsed, verified, modified, and re-zipped successfully in scratch tests.
- Template statuses emitted: `"tiktok.v2"` and `"shopee.v2"`.
- "Rejected" worksheet includes `Product`, `SKU`, and structured `Reason`.
