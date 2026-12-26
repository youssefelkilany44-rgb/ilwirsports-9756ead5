ROOT = "."

path = f"{ROOT}/src/styles.css"
src = open(path, encoding="utf-8").read()
if "oklch(0.24 0.065 158)" in src:
    print("styles already patched")
    raise SystemExit(0)

pairs = [
    (
        "  --onyx: oklch(0.13 0 0); /* #0A0A0A */",
        "  --onyx: oklch(0.24 0.065 158); /* Dark-mode surface: brand emerald-tinted green (readable, not black) */",
    ),
    (
        "  --obsidian: oklch(0.205 0.004 160); /* R146 dark-mode card separation lift */",
        "  --obsidian: oklch(0.295 0.07 158); /* Dark-mode card surface — brand emerald green lift */",
    ),
    (
        "  --graphite: oklch(0.265 0.005 160); /* R146 secondary control separation lift */",
        "  --graphite: oklch(0.335 0.06 157); /* Dark-mode secondary/muted control — brand emerald green lift */",
    ),
    ("  --ask-sheet: oklch(0.135 0.015 162 / 0.98);", "  --ask-sheet: oklch(0.24 0.06 160 / 0.98);"),
    ("  --ask-composer: oklch(0.155 0.016 162 / 0.98);", "  --ask-composer: oklch(0.27 0.06 160 / 0.98);"),
    ("  --ask-well: oklch(0.205 0.014 162 / 0.72);", "  --ask-well: oklch(0.33 0.06 160 / 0.8);"),
    ("  --ask-border: oklch(0.78 0.17 156 / 0.34);", "  --ask-border: oklch(0.78 0.17 156 / 0.45);"),
    ("  --badge-emerald-bg: oklch(0.32 0.09 158);", "  --badge-emerald-bg: oklch(0.38 0.1 158);"),
    ("  --banner-danger-bg: oklch(0.24 0.08 20);", "  --banner-danger-bg: oklch(0.3 0.09 20);"),
    ("  --banner-emerald-bg: oklch(0.22 0.06 158);", "  --banner-emerald-bg: oklch(0.34 0.09 158);"),
    ("  --banner-warning-bg: oklch(0.25 0.07 78);", "  --banner-warning-bg: oklch(0.32 0.08 78);"),
    ("  --track-pending: oklch(1 0 0 / 0.22);", "  --track-pending: oklch(0.86 0.1 156 / 0.35);"),
    ("  --border: oklch(1 0 0 / 21%);", "  --border: oklch(0.86 0.1 156 / 30%);"),
    ("  --input: oklch(1 0 0 / 26%);", "  --input: oklch(0.88 0.11 156 / 42%);"),
    (
        "  --surface-hero-radar: linear-gradient(180deg, oklch(0.17 0.015 160) 0%, oklch(0.13 0.01 160) 100%);",
        "  --surface-hero-radar: linear-gradient(180deg, oklch(0.3 0.07 158) 0%, oklch(0.23 0.06 158) 100%);",
    ),
    (
        "  --surface-card-emerald: linear-gradient(135deg, oklch(0.2 0.03 158 / 0.55) 0%, oklch(0.17 0.01 158 / 0.85) 100%);",
        "  --surface-card-emerald: linear-gradient(135deg, oklch(0.34 0.08 158 / 0.75) 0%, oklch(0.27 0.065 158 / 0.92) 100%);",
    ),
    (
        "  --surface-card-gold: linear-gradient(135deg, oklch(0.22 0.035 82 / 0.5) 0%, oklch(0.17 0.01 82 / 0.85) 100%);",
        "  --surface-card-gold: linear-gradient(135deg, oklch(0.33 0.075 90 / 0.6) 0%, oklch(0.27 0.06 158 / 0.92) 100%);",
    ),
    (
        "  --gradient-onyx: linear-gradient(180deg, oklch(0.18 0 0) 0%, oklch(0.1 0 0) 100%);",
        "  --gradient-onyx: linear-gradient(180deg, oklch(0.3 0.07 158) 0%, oklch(0.21 0.06 158) 100%);",
    ),
    (
        """  --auth-overlay:
    linear-gradient(
      180deg,
      oklch(0.12 0.02 160 / 0.55) 0%,
      oklch(0.08 0.02 160 / 0.82) 45%,
      oklch(0.05 0.01 160 / 0.96) 100%
    ),
    radial-gradient(70% 50% at 50% 0%, oklch(0.42 0.12 160 / 0.35), transparent 70%);""",
        """  --auth-overlay:
    linear-gradient(
      180deg,
      oklch(0.28 0.07 160 / 0.65) 0%,
      oklch(0.22 0.065 160 / 0.88) 45%,
      oklch(0.19 0.055 160 / 0.96) 100%
    ),
    radial-gradient(70% 50% at 50% 0%, oklch(0.68 0.16 158 / 0.35), transparent 70%);""",
    ),
    ("  --surface-glass: oklch(1 0 0 / 0.068);", "  --surface-glass: oklch(0.86 0.1 156 / 0.1);"),
    ("  --surface-elevated: oklch(0.22 0.004 160);", "  --surface-elevated: oklch(0.33 0.065 158);"),
    ("  --hairline: oklch(1 0 0 / 0.135);", "  --hairline: oklch(0.86 0.1 156 / 0.22);"),
    ("  --hairline-strong: oklch(1 0 0 / 0.24);", "  --hairline-strong: oklch(0.88 0.11 156 / 0.36);"),
    (
        """html[data-clarity="high"] {
  --obsidian: oklch(0.225 0.005 160);
  --graphite: oklch(0.29 0.006 160);
  --border: oklch(1 0 0 / 34%);
  --input: oklch(1 0 0 / 38%);
  --hairline: oklch(1 0 0 / 0.24);
  --hairline-strong: oklch(1 0 0 / 0.36);
  --mist: oklch(0.89 0.005 90);
}""",
        """html[data-clarity="high"] {
  --obsidian: oklch(0.32 0.07 158);
  --graphite: oklch(0.37 0.06 157);
  --border: oklch(0.88 0.11 156 / 38%);
  --input: oklch(0.88 0.11 156 / 44%);
  --hairline: oklch(0.88 0.11 156 / 0.28);
  --hairline-strong: oklch(0.88 0.11 156 / 0.42);
  --mist: oklch(0.89 0.005 90);
}""",
    ),
]

for idx, (old, new) in enumerate(pairs):
    count = src.count(old)
    assert count == 1, f"anchor {idx} matched {count} times: {old[:60]}"
    src = src.replace(old, new)

open(path, "w", encoding="utf-8").write(src)
print("styles.css dark-mode emerald surface patched")
