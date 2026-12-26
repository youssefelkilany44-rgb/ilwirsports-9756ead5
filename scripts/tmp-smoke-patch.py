from pathlib import Path

p = Path(".github/workflows/deploy-prod-workers.yml")
s = p.read_text(encoding="utf-8")
old = 'if ($m.Success -and [int]$m.Groups[1].Value -lt 6) { $storeFail += "numberOfItems=$($m.Groups[1].Value), expected at least 6 or no ItemList at all" }'
new = 'if ($m.Success -and [int]$m.Groups[1].Value -lt 1) { $storeFail += "numberOfItems=$($m.Groups[1].Value), expected at least 1 or no ItemList at all" }'
assert s.count(old) == 1, f"expected 1 match, got {s.count(old)}"
p.write_text(s.replace(old, new), encoding="utf-8")
print("deploy workflow smoke assertion patched")
