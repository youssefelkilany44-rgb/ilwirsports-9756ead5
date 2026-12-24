import sys

EDITS = [
    {
        "path": "src/test/2026-12-24-cancelled-session-and-rsvp-trail.test.tsx",
        "old": 'vi.mock("@tanstack/react-start", () => ({\n  useServerFn: (fn: unknown) => fn,\n  createServerFn: () => {',
        "new": 'vi.mock("@tanstack/react-start", () => ({\n  useServerFn: (fn: unknown) => fn,\n  createIsomorphicFn: () => {\n    const iso = Object.assign(() => null, {\n      client: (_fn: unknown): unknown => iso,\n      server: (_fn: unknown): unknown => iso,\n    });\n    return iso;\n  },\n  createServerFn: () => {',
    },
]

changed = []
for e in EDITS:
    p = e["path"]
    s = open(p, encoding="utf-8", newline="").read()
    if e["new"] in s:
        print("already applied:", p)
        continue
    c = s.count(e["old"])
    if c != 1:
        print("FAIL", p, "old occurrences:", c)
        sys.exit(1)
    s = s.replace(e["old"], e["new"])
    open(p, "w", encoding="utf-8", newline="").write(s)
    changed.append(p)
    print("edited", p)

print("changed:", changed)
