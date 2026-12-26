-- Match Centre "Where to Watch" viewing directory (admin-managed).
-- Only verified, active rows are public. General broadcaster channels are
-- labelled "Visit broadcaster" / "زيارة القناة الرسمية"; a "Watch match" /
-- "شاهد المباراة" button is allowed only for a verified live_event link tied
-- to a specific fixture. No unlicensed streams and no subscription sales.

create table if not exists public.match_viewing_directory (
  id uuid primary key default gen_random_uuid(),
  competition_id text null,
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  country_name_en text not null,
  country_name_ar text not null,
  broadcaster_name_en text not null,
  broadcaster_name_ar text not null,
  link_kind text not null check (link_kind in ('channel', 'live_event')),
  platform_en text not null default '',
  platform_ar text not null default '',
  url text not null check (url ~ '^https://'),
  match_id text null,
  verified boolean not null default false,
  active boolean not null default true,
  last_checked_on date not null default current_date,
  notes text null,
  created_by uuid null,
  updated_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint match_viewing_live_event_needs_match
    check (link_kind <> 'live_event' or (match_id is not null and btrim(match_id) <> ''))
);

comment on table public.match_viewing_directory is
  'Admin-managed Where to Watch directory for /match-centre. Public reads only verified + active rows; general channel links never use the Watch match label.';

create index if not exists match_viewing_directory_country_idx
  on public.match_viewing_directory (country_code, active, verified, last_checked_on desc);

create index if not exists match_viewing_directory_match_idx
  on public.match_viewing_directory (match_id) where match_id is not null;

alter table public.match_viewing_directory enable row level security;

drop policy if exists "Public reads verified active viewing links" on public.match_viewing_directory;
create policy "Public reads verified active viewing links"
  on public.match_viewing_directory
  for select
  to anon, authenticated
  using (active = true and verified = true);

revoke insert, update, delete, truncate, references, trigger
  on table public.match_viewing_directory from anon, authenticated;
grant select on table public.match_viewing_directory to anon, authenticated;
grant all on table public.match_viewing_directory to service_role;

insert into public.match_viewing_directory
  (competition_id, country_code, country_name_en, country_name_ar,
   broadcaster_name_en, broadcaster_name_ar, link_kind,
   platform_en, platform_ar, url, match_id, verified, active,
   last_checked_on, notes)
select
  v.competition_id, v.country_code, v.country_name_en, v.country_name_ar,
  v.broadcaster_name_en, v.broadcaster_name_ar, v.link_kind,
  v.platform_en, v.platform_ar, v.url, null, true, true,
  date '2026-12-26', v.notes
from (values
  ('4829', 'EG', 'Egypt', 'مصر', 'ON Sport', 'أون سبورت', 'channel',
   'YouTube', 'يوتيوب', 'https://www.youtube.com/@ONSporteg',
   'Official ON Sport YouTube channel (3.82M subscribers), verified 26 Dec 2026'),
  ('4829', 'EG', 'Egypt', 'مصر', 'ON Sport', 'أون سبورت', 'channel',
   'Android app', 'تطبيق أندرويد',
   'https://play.google.com/store/apps/details?id=com.clicks.onSportsKora',
   'Official ON Sport Android app by Clicks Egypt (Google Play), verified 26 Dec 2026'),
  ('4829', 'EG', 'Egypt', 'مصر', 'ON Sport', 'أون سبورت', 'channel',
   'iPhone & iPad app', 'تطبيق آيفون وآيباد',
   'https://apps.apple.com/eg/app/on-sport/id6739005642',
   'Official ON Sport iOS app by Clicks (App Store), verified 26 Dec 2026'),
  ('4829', 'EG', 'Egypt', 'مصر', 'ON Sport', 'أون سبورت', 'channel',
   'Official Facebook page', 'صفحة فيسبوك الرسمية',
   'https://www.facebook.com/OnTimeSports',
   'Official ON Sport Facebook page (12M followers), verified 26 Dec 2026')
) as v(competition_id, country_code, country_name_en, country_name_ar,
       broadcaster_name_en, broadcaster_name_ar, link_kind,
       platform_en, platform_ar, url, notes)
where not exists (
  select 1
  from public.match_viewing_directory m
  where m.country_code = v.country_code
    and m.broadcaster_name_en = v.broadcaster_name_en
    and m.url = v.url
);

notify pgrst, 'reload schema';
