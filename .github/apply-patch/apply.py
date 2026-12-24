import difflib, hashlib, re, sys

PATCH_PATH = sys.argv[1] if len(sys.argv) > 1 else '.github/apply-patch/rsvp-cancelled-fix.patch'
EXPECT = {
    "src/lib/session-detail-state.ts": "48ab39b7c26e7efca422849c21baa9dee2b8e577",
    "src/lib/rsvp-audit-derive.ts": "f2306fdaf8ae853e0daf52baa435c6eced0a5989",
    "src/lib/session-attendance.functions.ts": "42e3d75ac6d306432523cd364dbe2271bb73fed4",
    "src/routes/sessions.$sessionId.tsx": "fb548b594a2fe90287ef9705a43e8acefaa91cd6",
    "src/components/sessions/ManageSessionSheet.tsx": "27416e33f6251892933c0ddf3ed297e686fd276f",
    "src/test/session-detail-state.test.ts": "5e24b01a017e74186e986c8b99119d72684c6652",
    "src/test/029-session-error-recovery.test.tsx": "b231d07308ee49552a72f5b6bfdd13a59a8ae8a4",
    "src/test/2026-12-24-cancelled-session-and-rsvp-trail.test.tsx": "f68b5298cd8fbf40b1891bdd592c34e35fa9729e",
}

def blob_sha(b):
    return hashlib.sha1(b"blob %d\0" % len(b) + b).hexdigest()

def parse_patch(text):
    files = []
    for chunk in re.split(r'(?m)^(?=diff --git )', text):
        if not chunk.startswith('diff --git '):
            continue
        lines = chunk.split('\n')
        if lines and lines[-1] == '':
            lines.pop()
        m = re.match(r'diff --git a/(.+?) b/(.+)$', lines[0])
        path = m.group(2)
        is_new = any(l.startswith('new file mode') for l in lines[1:4])
        hunks = []
        cur = None
        for l in lines[1:]:
            if l.startswith('@@'):
                mm = re.match(r'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@', l)
                cur = {'old_start': int(mm.group(1)), 'ops': []}
                hunks.append(cur)
            elif l.startswith('--- ') or l.startswith('+++ '):
                continue
            elif cur is not None and l[:1] in (' ', '-', '+'):
                cur['ops'].append((l[0], l[1:]))
        files.append((path, is_new, hunks))
    return files

ok = True
for path, is_new, hunks in parse_patch(open(PATCH_PATH, encoding='utf-8').read()):
    if path not in EXPECT:
        print("UNEXPECTED PATH", path)
        ok = False
        continue
    if is_new:
        bodies = [b for h in hunks for (t, b) in h['ops'] if t == '+']
        content = ''.join(b + '\n' for b in bodies)
        with open(path, 'w', encoding='utf-8', newline='') as f:
            f.write(content)
    else:
        raw = open(path, 'r', encoding='utf-8', newline='').read()
        trailing_nl = raw.endswith('\n')
        cur = raw.split('\n')
        if trailing_nl:
            cur.pop()
        offset = 0
        for h in hunks:
            ops = h['ops']
            old = [b for (t, b) in ops if t in ' -']
            pos = h['old_start'] - 1 + offset

            def ratio_at(i):
                w = cur[i:i + len(old)]
                if len(w) < len(old):
                    return -1.0
                return difflib.SequenceMatcher(None, old, w, autojunk=False).ratio()

            best_i, best_r = pos, ratio_at(pos)
            if best_r < 0.999:
                for i in range(0, max(0, len(cur) - len(old)) + 1):
                    rr = ratio_at(i)
                    if rr > best_r:
                        best_r, best_i = rr, i
            if best_r < 0.75:
                print(f"FAIL {path} hunk@{h['old_start']}: best context similarity {best_r:.2f} at line {best_i + 1}")
                ok = False
                continue
            i = best_i
            win = cur[i:i + len(old)]
            out = []
            oi = 0
            for (t, b) in ops:
                if t == ' ':
                    out.append(win[oi] if oi < len(win) else b)
                    oi += 1
                elif t == '-':
                    oi += 1
                elif t == '+':
                    out.append(b)
            cur[i:i + len(old)] = out
            offset += (i - pos) + len(out) - len(old)
            print(f"hunk {path}@{h['old_start']} sim={best_r:.3f} at line {i + 1} ({len(out)} lines)")
        with open(path, 'w', encoding='utf-8', newline='') as f:
            f.write('\n'.join(cur) + ('\n' if trailing_nl else ''))
    data = open(path, 'rb').read()
    sha = blob_sha(data)
    good = sha == EXPECT[path]
    print(('OK   ' if good else 'HASH-MISMATCH ') + f"{path} {sha}")
    if not good:
        ok = False

print("RESULT:", "ALL HASHES MATCH" if ok else "FAILED")
sys.exit(0 if ok else 1)
