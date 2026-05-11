import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Image as ImageIcon, ChevronLeft, Lock, Globe2 } from "lucide-react";
import { listAlbums, createAlbum, type Album } from "@/lib/gallery";
import { SmartImage } from "@/components/SmartImage";
import { toast } from "sonner";

export const Route = createFileRoute("/gallery")({
  head: () => ({
    meta: [
      { title: "Gallery — ILWIR" },
      { name: "description", content: "Memories from sessions, clubs, and tournaments." },
    ],
  }),
  component: GalleryIndex,
});

function GalleryIndex() {
  const nav = useNavigate();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    listAlbums().then(setAlbums).catch((e) => {
      toast.error((e as Error).message);
      setAlbums([]);
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const a = await createAlbum({ title, description: desc });
      nav({ to: "/gallery/$albumId", params: { albumId: a.id } });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border/50 bg-background/85 px-4 py-3 backdrop-blur-xl">
        <Link to="/profile" className="grid h-9 w-9 place-items-center rounded-full bg-card/60 text-pearl">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-display text-base font-bold uppercase tracking-[0.18em] text-pearl">Gallery</h1>
        <button
          onClick={() => setOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft"
          aria-label="New album"
        >
          <Plus className="h-4 w-4" />
        </button>
      </header>

      <div className="px-4 pt-4">
        {albums === null && (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-square animate-pulse rounded-2xl bg-card" />
            ))}
          </div>
        )}
        {albums?.length === 0 && (
          <div className="mt-12 grid place-items-center gap-3 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-3xl bg-emerald-core/15">
              <ImageIcon className="h-7 w-7 text-emerald-glow" />
            </div>
            <h2 className="font-display text-lg font-bold text-pearl">No albums yet</h2>
            <p className="max-w-xs text-sm text-mist">Capture the brotherhood — create your first album to share match photos and videos.</p>
            <button
              onClick={() => setOpen(true)}
              className="mt-1 rounded-full bg-gradient-emerald px-5 py-2.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft"
            >
              Create album
            </button>
          </div>
        )}
        {albums && albums.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {albums.map((a) => (
              <Link
                key={a.id}
                to="/gallery/$albumId"
                params={{ albumId: a.id }}
                className="group relative overflow-hidden rounded-2xl border border-border/50 bg-card shadow-elegant"
              >
                <div className="aspect-square">
                  {a.cover_url ? (
                    <SmartImage
                      src={a.cover_url}
                      alt={a.title}
                      width={320}
                      sizes="(max-width: 640px) 50vw, 320px"
                      surface="gallery-albums"
                      className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-gradient-to-br from-emerald-deep/40 to-onyx">
                      <ImageIcon className="h-8 w-8 text-emerald-glow/70" />
                    </div>
                  )}
                </div>
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-mist">
                    {a.is_public ? <Globe2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    <span>{a.is_public ? "Public" : "Private"}</span>
                  </div>
                  <h3 className="mt-0.5 line-clamp-1 font-display text-sm font-bold text-pearl">{a.title}</h3>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-[80] grid place-items-end bg-black/70 backdrop-blur-sm sm:place-items-center" onClick={() => setOpen(false)}>
          <form
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl border border-border bg-onyx p-5 shadow-elegant sm:rounded-3xl"
          >
            <h2 className="font-display text-lg font-bold text-pearl">New album</h2>
            <p className="text-xs text-mist">Group your media around a session, tournament, or memory.</p>
            <label className="mt-4 block text-[10px] uppercase tracking-[0.2em] text-mist">Title</label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              required
              placeholder="Final match — Sunday brotherhood"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
            />
            <label className="mt-3 block text-[10px] uppercase tracking-[0.2em] text-mist">Description</label>
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Optional"
              className="mt-1 w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
            />
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="flex-1 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-mist">
                Cancel
              </button>
              <button type="submit" disabled={creating || !title.trim()} className="flex-1 rounded-full bg-gradient-emerald px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft disabled:opacity-50">
                {creating ? "Creating…" : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
