from pathlib import Path

p = Path('src/components/cards/PremiumSessionCard.tsx')
s = p.read_text()

old = '''      onDragEnd={(_, info) => {
        setSwipeProgress(0);
        if (info.offset.x > 70 || info.velocity.x > 500) open();
      }}
'''

new = old + '''      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.("a,button,input,textarea,select,label")) return;
        open();
      }}
'''

if s.count(old) != 1:
    raise SystemExit(f'expected exactly one anchor, found {s.count(old)}')

p.write_text(s.replace(old, new, 1))
print('patched')
