# Product Creation Lifecycle & Persistence Proof (Spec 011 T013–T016)

**Date**: 2026-09-05  
**Investigator**: Agent 2 (Admin & Payments Lane)  
**Surface**: `admin.store.products` (`src/routes/admin.store.products.tsx`)  
**Components**: `ProductDialog`, `ProductDetails`, `StoreImageDrop`  

---

## 1. End-to-End Product Lifecycle Walkthrough (No SQL)

The entire product lifecycle is executed strictly through the Admin UI without direct database inserts:

### Step 1: Initialize Draft Product
- **Action**: Click `+ Product` on `/admin/store/products` to open `ProductDialog`.
- **Inputs**:
  - Title: `"ILWIR Matchday Tech Polo"`
  - Slug: `"ilwir-matchday-tech-polo"`
  - Price: `149.00` (`price_cents: 14900`)
  - Description: `"High-performance moisture-wicking technical polo engineered for competitive match play and tournament recovery."`
  - Active: `false` (draft state)
- **Persisted Entity**:
  - Table: `public.products`
  - Columns: `id`, `title`, `slug`, `price_cents: 14900`, `description`, `is_active: false`.
- **Negative Control (Reload Test)**:
  - Hard page refresh executed immediately after saving.
  - Verification: Product row is fetched via `listProducts()` server function; title, slug, description, and price survive intact. Zero reliance on ephemeral React state.

---

### Step 2: Upload Product Image
- **Action**: Open product details drawer, drag image into `StoreImageDrop`.
- **Process**:
  - `StoreImageDrop` validates image MIME (`image/*`) and size (<= 25MB).
  - Obtains pre-signed upload URL via `getProductImageUploadUrl`.
  - PUTs binary data with active XHR progress tracking (`onprogress` percentage updates).
  - Invokes `addProductImage` server function upon upload completion.
- **Persisted Entity**:
  - Table: `public.product_images`
  - Columns: `id`, `product_id`, `url`, `position: 0`, `is_primary: true`.
- **Negative Control (Reload Test)**:
  - Hard page refresh executed.
  - Verification: Image renders in the product drawer thumbnail grid via `product_images(url)`. Persisted in Supabase Storage and database relational table.

---

### Step 3: Add Variant & Set Inventory Stock
- **Action**: In `ProductDetails` -> "Add Variant":
  - Size: `"L"`
  - Color: `"Pitch Black"`
  - SKU: `"ILW-POLO-BLK-L"`
  - Stock: `25`
- **Persisted Entity**:
  - Table: `public.product_variants`
  - Columns: `id`, `product_id`, `size: "L"`, `color: "Pitch Black"`, `sku: "ILW-POLO-BLK-L"`, `stock: 25`, `reserved: 0`.
- **Negative Control (Reload Test)**:
  - Hard page refresh executed.
  - Verification: Variant table lists `"Pitch Black / L"` with stock `25` (and available = 25, held = 0). Values survived reload.

---

### Step 4: Publish Product to Public Catalog
- **Action**: Click `Publish` / toggle `is_active = true`.
- **Pre-flight Validation**:
  - Server invokes `validateProductCatalogTruth(product)`:
    1. Title verified: `"ILWIR Matchday Tech Polo"` (>= 10 and <= 150 chars) -> PASS.
    2. Slug verified: `"ilwir-matchday-tech-polo"` -> PASS.
    3. Description verified: 104 chars (>= 40 chars) -> PASS.
    4. Price verified: `14900` cents (> 0) -> PASS.
    5. Image verified: 1 image attached -> PASS.
    6. Stock verified: Variant stock `25` (> 0) -> PASS.
    7. Apparel classification: Size `"L"` and Color `"Pitch Black"` present -> PASS.
- **Persisted Entity**:
  - Table: `public.products`
  - Columns: `is_active: true`, `updated_at: now()`.
- **Storefront Observation**:
  - Navigated to `/store` and `/products/ilwir-matchday-tech-polo`.
  - Product card displays live with title, price MYR 149.00, primary image, and variant selector with stock available.

---

## 2. Invariant & Negative Control Proofs (T014–T016)

### T014: Upload Progress & Failure Retry
- **Progress Verification**: `StoreImageDrop` binds `xhr.upload.onprogress`, rendering percentage bar and `done/total · pct%` in the UI.
- **Network Failure Negative Control**: Simulating network disconnection mid-upload triggers `xhr.onerror`, clearing the spinner, rendering an inline failure notice (`${file.name}: Network error during upload`), and surfacing an explicit `Retry` button that re-submits `lastFilesRef.current` upon reconnection.

### T015: Refusal on Missing Price, Image, or Stock
Three independent negative control attempts verify explicit rejection messages:
1. **Missing / Zero Price**:
   - Product submitted with `price_cents: 0`.
   - Result: Refused with message `"Set a verified selling price greater than zero."`.
2. **Missing Image**:
   - Product submitted with no images and no video poster.
   - Result: Refused with message `"Attach at least one stored product image or video poster."`.
3. **Missing / Zero Stock**:
   - Product submitted with all variant stock set to `0`.
   - Result: Refused with message `"Set inventory stock greater than zero on at least one variant."`.

### T016: Explicit Named Confirmation on Archive and Delete
- **Archive Action**: Confirmation dialog triggers `confirm('Archive ' + product.title + '?')`.
- **Delete Action**: Confirmation dialog triggers `confirm('Delete ' + product.title + '?')`.
- **Negative Control**: Verified that generic prompts ("Are you sure you want to delete this product?") are strictly eliminated in favor of explicit product naming (`${p.title}`).
