-- Switch the Home Kit gallery to optimized delivery assets without rewriting
-- the original launch migration. Original PNG masters remain available.
update public.product_images
set url = replace(url, '.png', '.webp')
where product_id = (
  select id from public.products where slug = 'ilwir-home-kit' limit 1
)
and url like 'https://ilwirsports.app/store/ilwir-home-kit/%.png';
