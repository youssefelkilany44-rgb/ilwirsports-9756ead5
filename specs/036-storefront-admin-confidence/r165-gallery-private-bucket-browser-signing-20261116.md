# Spec036 R165 — private-bucket Gallery viewer media

Derived implementation of owner R164 annotation 1/5. Not a new screenshot annotation.

## Read-only evidence, 16 Nov 2026 MYT
- gallery-media is a private Supabase Storage bucket. Storage RLS SELECT permits authorized authenticated owner/admin and eligible public/session/club album viewers.
- The signed-in gallery upload path saves a getPublicUrl reference to an object in that private bucket; this is not a download credential. Gallery album covers, photo items, video items and immediate post-upload previews can therefore break even when upload succeeded.
- The existing route uses validateMedia for photos and videos and GalleryLightbox renders video controls. No live video-upload proof exists from this work.

## Coordinated source patch
- [x] New gallery-signed-media.ts safely validates gallery object path, rejects path traversal and incorrect album scope, signs with current authenticated Supabase client subject to storage RLS, batches/deduplicates requests, applies one-hour expiry, fails closed.
- [x] gallery.ts signs album covers and item photo/video media on read for listAlbums/getAlbum/scoped pages/listItems, including newly uploaded items and owner cover changes. It persists only unprivileged canonical storage references, never a signed token.
- [x] 6/6 focused unit tests passed for path validation, URL reference extraction, RLS/network failure, batch resolution and source contracts.
- [ ] Protected 8GB TypeScript/pre-push guard, PR review after R164 Lovable changes, exact-source import, new production deploy, authenticated Gallery media QA.
- [ ] Actual physical-device upload of permitted photo and video fixture; member/club/session RLS account QA, expired signed link refresh, existing external URLs lacking storage_path.

## Safety
Do not make gallery-media public: private albums exist. No user album records, media, payment, reviews, votes, XP or SEO articles have been changed. Do not claim successful live upload before role-based browser acceptance.
