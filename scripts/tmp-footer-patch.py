import io

path = "src/routes/__root.tsx"
s = io.open(path, encoding="utf-8").read()

old_block = '''      {/*
        `gap-3` (12px) is not cosmetic: each pill is 32px tall and `tap-44`
        expands its hit area to 44px, so the vertical pitch has to be >= 44px
        or neighbouring hit areas overlap and a tap on the 4px seam lands on
        whichever link paints last. 32 + 12 = 44 exactly.
      */}
      <ul className="mt-3 flex flex-wrap gap-3 text-[12px]">'''
new_block = '''      {/*
        Each pill is its own 44px-tall tap target (min-h-11), so the hit box
        IS the element box and neighbouring rows can never overlap: a tap
        anywhere inside a pill lands on that pill.
      */}
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-[12px]">'''
assert old_block in s, "footer comment/list not found"
s = s.replace(old_block, new_block, 1)

old_a = 'className="tap-44 inline-flex items-center rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-pearl transition hover:border-gold/40"'
new_a = 'className="inline-flex min-h-11 items-center rounded-full border border-gold/20 bg-card/40 px-3 text-pearl transition hover:border-gold/40"'
assert old_a in s, "footer pill class not found"
s = s.replace(old_a, new_a, 1)

io.open(path, "w", encoding="utf-8").write(s)
print("patched footer pills")
