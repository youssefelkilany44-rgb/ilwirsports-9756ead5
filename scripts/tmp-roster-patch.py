import pathlib

PATH = "src/components/sessions/SessionDetailParts.tsx"
p = pathlib.Path(PATH)
s = p.read_text()

anchor = 'const rows: any[] = Array.isArray(participants) ? participants : [];'
assert s.count(anchor) == 1, "rows anchor not found exactly once"
insert = (
    anchor
    + '\n  // A departed row is not a participant. `left` and `kicked` stay in the payload\n'
    + '  // because the page reads the viewer own row for the left/removed banners;\n'
    + '  // only rows still in the game belong in the roster heading and list.\n'
    + '  const visibleRows = rows.filter(\n'
    + '    (row) =>\n'
    + '      row.status === "joined" ||\n'
    + '      row.status === "attended" ||\n'
    + '      row.status === "waitlist",\n'
    + '  );'
)
s = s.replace(anchor, insert, 1)

heading = '{t("sd.participants", { n: rows.length })}'
assert s.count(heading) == 1, "heading not found exactly once"
s = s.replace(heading, '{t("sd.participants", { n: visibleRows.length })}', 1)

listmap = '{rows.map((p) => {'
assert s.count(listmap) == 1, "roster list map not found exactly once"
s = s.replace(listmap, '{visibleRows.map((p) => {', 1)

p.write_text(s)
print("patched", PATH)
