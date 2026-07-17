alter table public.product_variants
  add column if not exists gtin text,
  add column if not exists mpn text;

alter table public.product_variants
  drop constraint if exists product_variants_gtin_format,
  add constraint product_variants_gtin_format
    check (gtin is null or gtin ~ '^[0-9]{8,14}$'),
  drop constraint if exists product_variants_mpn_length,
  add constraint product_variants_mpn_length
    check (mpn is null or char_length(mpn) between 1 and 70);

comment on column public.product_variants.gtin is
  'Manufacturer-assigned GTIN only. Never copy an internal SKU into this field.';
comment on column public.product_variants.mpn is
  'Manufacturer-assigned part number only. Never copy an internal SKU into this field.';
