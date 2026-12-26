import pathlib, sys
p = pathlib.Path("src/routes/suppliers.tsx")
s = p.read_text(encoding="utf-8")
for line in [
    '    sections: ["Company & contact", "Brands & catalogue", "Stock & shipping", "Pricing & notes"],\n',
    '    sections: ["الشركة والتواصل", "العلامات والكتالوج", "المخزون والشحن", "الأسعار والملاحظات"],\n',
]:
    if line not in s:
        sys.exit("sections line missing")
    s = s.replace(line, "")
anchor = "const EMAIL_PATTERN = /^[^@ ]+@[^@. ]+([.][^@. ]{2,})+$/;\n"
if anchor not in s:
    sys.exit("anchor missing")
sections = '''
const SECTIONS: Record<Lang, string[]> = {
  en: ["Company & contact", "Brands & catalogue", "Stock & shipping", "Pricing & notes"],
  ar: ["الشركة والتواصل", "العلامات والكتالوج", "المخزون والشحن", "الأسعار والملاحظات"],
};
'''
if "const SECTIONS" not in s:
    s = s.replace(anchor, anchor + sections, 1)
old = '''  const grouped = useMemo(
    () =>
      c.sections.map((title, index) => ({
        title,
        fields: FIELDS.filter((field) => field.group === index),
      })),
    [c],
  );'''
new = '''  const sections = SECTIONS[lang];
  const grouped = useMemo(
    () =>
      sections.map((title, index) => ({
        title,
        fields: FIELDS.filter((field) => field.group === index),
      })),
    [sections],
  );'''
if old not in s:
    sys.exit("grouped memo block missing")
s = s.replace(old, new, 1)
p.write_text(s, encoding="utf-8")
print("fixed suppliers.tsx", len(s))
