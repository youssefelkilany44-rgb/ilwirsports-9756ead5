import fs from "node:fs";

/**
 * Finds user-facing English string literals in JS/TS code (not JSX text):
 * "Some words" where the literal starts with a capital letter and contains a
 * space, excluding className/style/test-id and t("...") keys.
 */
const SKIP_PROPS = /(className|class|style|testid|data-|to=|href=|src=|id=|variant=|size=|tone=|color=|type=|key=|value=|role=)/;

for (const f of process.argv.slice(2)) {
  const lines = fs.readFileSync(f, "utf8").split("\n");
  const hits = [];
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return;
    for (const m of line.matchAll(/"([^"\\]{6,140})"/g)) {
      const v = m[1];
      if (!/^[A-Z]/.test(v)) continue;
      if (!/\s/.test(v)) continue;
      if (SKIP_PROPS.test(line)) continue;
      hits.push(`${i + 1}\t${v}`);
    }
  });
  console.log(`\n### ${f.split("/").pop()}  code-literals=${hits.length}`);
  for (const h of hits) console.log("  " + h);
}
