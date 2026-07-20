-- Keep the launch storefront honest and reversible: old authored content remains in
-- the database as drafts, while the public store is limited to the ILWIR Home Kit.
update public.store_homepage_sections
set status = 'draft'
where status = 'published';

update public.store_collections
set status = 'draft'
where status = 'published';

-- A frozen version can otherwise restore products and collections from before launch.
update public.store_deployment
set active_version_id = null
where active_version_id is not null;
