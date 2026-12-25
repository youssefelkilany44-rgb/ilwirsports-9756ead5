import pathlib

p1 = pathlib.Path("src/lib/staff-lens.functions.ts")
s1 = p1.read_text()
old1 = '.eq("actor_user_id", userId)'
if old1 not in s1:
    raise SystemExit("staff-lens pattern missing")
p1.write_text(s1.replace(old1, '.eq("actor_id", userId)'))

p2 = pathlib.Path("src/lib/journal.functions.ts")
s2 = p2.read_text()
old_head = "        const [reviewRows, { data: photoRows }] = await Promise.all(["
if old_head not in s2:
    raise SystemExit("journal header pattern missing")
s2 = s2.replace(old_head, "        const [reviewRows, photoRows] = await Promise.all([")
old2 = '''          (supabaseAdmin as any)
            .from("gallery_items")
            .select("session_id")
            .in("session_id", sessionIds),'''
if old2 not in s2:
    raise SystemExit("journal gallery pattern missing")
new2 = '''          (async () => {
            const { data: albumRows } = await (supabaseAdmin as any)
              .from("gallery_albums")
              .select("id, session_id")
              .in("session_id", sessionIds);
            const albums = (albumRows ?? []) as Array<{ id: string; session_id: string | null }>;
            const albumToSession = new Map(albums.map((a) => [a.id, a.session_id]));
            if (albumToSession.size === 0) return [];
            const { data: itemRows } = await (supabaseAdmin as any)
              .from("gallery_items")
              .select("album_id")
              .in("album_id", Array.from(albumToSession.keys()));
            return ((itemRows ?? []) as Array<{ album_id: string }>).map((it) => ({
              session_id: albumToSession.get(it.album_id) ?? null,
            }));
          })(),'''
p2.write_text(s2.replace(old2, new2))
print("patched both files")
