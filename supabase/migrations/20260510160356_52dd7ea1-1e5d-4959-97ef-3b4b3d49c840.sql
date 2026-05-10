
insert into storage.buckets (id, name, public)
values ('store-assets', 'store-assets', true)
on conflict (id) do update set public = true;

create policy "store-assets public read"
on storage.objects for select
using (bucket_id = 'store-assets');

create policy "store-assets admin write"
on storage.objects for insert
to authenticated
with check (bucket_id = 'store-assets' and public.has_role(auth.uid(), 'admin'));

create policy "store-assets admin update"
on storage.objects for update
to authenticated
using (bucket_id = 'store-assets' and public.has_role(auth.uid(), 'admin'));

create policy "store-assets admin delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'store-assets' and public.has_role(auth.uid(), 'admin'));
