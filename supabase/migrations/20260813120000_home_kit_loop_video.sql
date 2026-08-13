-- Wire the ILWIR Home Kit hero film (compressed 21.7MB -> 1.37MB, muted autoplay
-- loop). The storefront card + PDP already render <video muted loop playsInline>
-- when primary_media = 'video' and video_url is set. Assets ship in
-- public/store/ilwir-home-kit/ so they are served from the app origin.
update public.products
set
  video_url = 'https://ilwirsports.app/store/ilwir-home-kit/home-kit-film.mp4',
  video_poster_url = 'https://ilwirsports.app/store/ilwir-home-kit/home-kit-poster.webp',
  primary_media = 'video'
where slug = 'ilwir-home-kit';
