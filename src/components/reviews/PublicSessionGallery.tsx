import type { PublicSessionPhoto } from "@/lib/session-reviews.functions";

/** Session-gallery media from an already-public album. Never attribute it to a review. */
export function PublicSessionGallery({photos}:{photos:PublicSessionPhoto[]}) {
  if (!photos?.length) return null;
  return <section aria-label="Public session gallery" data-testid="recap-public-gallery" className="rounded-3xl border border-emerald-core/30 bg-card/60 p-5">
    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">Matchday gallery</p>
    <h2 className="mt-1 text-lg font-bold text-pearl">Public session photos</h2>
    <p className="mt-1 text-xs text-mist">Photos shared in the public session gallery. They are not attributed to individual reviews.</p>
    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map((photo)=><li key={photo.id} className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-onyx/40">
        <img src={photo.url} alt={photo.caption || "Public session gallery photograph"} loading="lazy" decoding="async" className="h-36 w-full object-cover"/>
        {photo.caption?<p dir="auto" className="p-2 text-xs leading-relaxed text-pearl">{photo.caption}</p>:null}
      </li>)}
    </ul>
  </section>;
}
