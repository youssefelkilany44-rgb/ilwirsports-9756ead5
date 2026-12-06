-- Expose product.metadata.quantity_breaks through store_public_products so the
-- public PDP can render the quantity-break tier ladder (preview already reads
-- raw metadata). Strictly validated: object with tiers array of
-- {sku: string, qty: number, badge?: string}; anything else is dropped,
-- matching the existing description_i18n / faq_i18n / size_chart pattern.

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
    ||
    case
      -- Quantity-break tier ladder ("1 / 2 / 3 piece"): strictly-validated
      -- array of {sku, qty, badge?} objects; anything else is dropped.
      when jsonb_typeof(raw -> 'quantity_breaks') = 'object'
       and jsonb_typeof(raw -> 'quantity_breaks' -> 'tiers') = 'array'
       and jsonb_array_length(raw -> 'quantity_breaks' -> 'tiers') >= 2
       and not exists (
         select 1
           from jsonb_array_elements(raw -> 'quantity_breaks' -> 'tiers') as tier(value)
          where jsonb_typeof(tier.value) <> 'object'
             or coalesce(jsonb_typeof(tier.value -> 'sku'), '') <> 'string'
             or coalesce(jsonb_typeof(tier.value -> 'qty'), '') <> 'number'
             or (tier.value ? 'badge' and jsonb_typeof(tier.value -> 'badge') <> 'string')
       )
      then jsonb_build_object('quantity_breaks',
        jsonb_build_object('tiers', raw -> 'quantity_breaks' -> 'tiers'))
      else '{}'::jsonb
    end
$fn$;

commit;
