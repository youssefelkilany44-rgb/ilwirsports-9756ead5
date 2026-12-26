import pathlib

p = pathlib.Path("src/routes/admin.sessions.tsx")
s = p.read_text()

reps = [
    ('<div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3">',
     '<div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center">'),
    ('<div className="min-w-0 flex-1">',
     '<div className="min-w-0 w-full sm:flex-1">'),
    ('<p className="truncate text-sm font-semibold text-foreground">{s.title}</p>',
     '<p className="break-words text-sm font-semibold leading-snug text-foreground">{s.title}</p>'),
    ('<p className="mt-0.5 truncate text-[11px] text-muted-foreground">',
     '<p className="mt-0.5 break-words text-[11px] text-muted-foreground">'),
    ('<code className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">',
     '<code className="max-w-full break-all rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">'),
    ('                    <span\n                      data-testid="admin-session-status"',
     '                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">\n                    <span\n                      data-testid="admin-session-status"'),
    ('                      <CalendarX2 className="h-3.5 w-3.5" /> Cancel\n                    </button>\n                  </div>',
     '                      <CalendarX2 className="h-3.5 w-3.5" /> Cancel\n                    </button>\n                    </div>\n                  </div>'),
]

for old, new in reps:
    n = s.count(old)
    assert n == 1, f"expected 1 match, got {n}: {old[:70]!r}"
    s = s.replace(old, new)

p.write_text(s)
print("admin.sessions.tsx patched")
