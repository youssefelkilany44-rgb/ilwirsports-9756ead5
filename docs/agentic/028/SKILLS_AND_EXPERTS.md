# Spec 028 — Skills & experts routing (with automatic discovery)

The planner cannot see the PC. Every worker MUST discover what is installed and pick the best match before coding each task.

## 1. Auto-discovery (run once per worker session, PowerShell)
```powershell
$BUS = 'D:\app\ilwirsports2\.agentic\ilwir\028'
$roots = @("$env:USERPROFILE\.claude\skills", "$PWD\.claude\skills", "$PWD\agent-context\skills", "$env:USERPROFILE\.claude\agents", "$PWD\.claude\agents", "$env:USERPROFILE\.workbuddy-ai")
$rows = foreach ($r in $roots) { if (Test-Path $r) {
  Get-ChildItem $r -Recurse -Include SKILL.md,*.md -ErrorAction SilentlyContinue |
   Where-Object { $_.Name -eq 'SKILL.md' -or $_.BaseName -like 'wb-expert-*' -or $_.DirectoryName -like '*agents*' } |
   ForEach-Object {
     $head = (Get-Content $_.FullName -TotalCount 12) -join ' '
     $desc = if ($head -match 'description:\s*(.+?)(\s---|$)') { $Matches[1] } else { '' }
     $name = if ($_.Name -eq 'SKILL.md') { $_.Directory.Name } else { $_.BaseName }
     "$name`t$($_.FullName)`t$($desc.Substring(0, [Math]::Min(160, $desc.Length)))" } } }
$rows | Sort-Object -Unique | Out-File "$BUS\skills-index.tsv" -Encoding utf8
"indexed $($rows.Count) skills/experts"
```
Then for each task: `Select-String -Path "$BUS\skills-index.tsv" -Pattern '<keywords from the task Skills line>'`, read the top 1–3 SKILL.md files fully, and write `skills used: <names>` in the lane file. If a named skill is missing, use the closest match and note `SUBSTITUTE <missing> → <used>`.

Mandatory: load `fable-5.1-intelligence-superpowers` (from `%USERPROFILE%\.claude\skills\`) at session start if present; `verification-before-completion` before marking any task done; `caveman` (terse mode) to save tokens when available.

## 2. Routing table (keywords to search → preferred skill / expert)
| Work type | Skills (search keywords) | Experts / agents |
|---|---|---|
| R0 / repo inventory | `git`, `verification-before-completion`, `deep-research` | code-explorer, planner |
| SQL / migrations / RLS | `database-migrations`, `postgres`, `supabase`, `security-review` | wb-expert-database*, database-reviewer, security-auditor |
| Payments / HitPay / manual | `hitpay` (repo), `payments`, `engineering-payments-billing-engineer` | payments-billing engineer, silent-failure-hunter |
| Admin orders | `ilwir-admin-orders` (repo) | wb-expert-product-management-expert |
| Product media / import | `ilwir-product-media-standard`, `ilwir-product-importer` (repo) | – |
| React UI / design | `react-patterns`, `frontend-design`, `design-*`, `accessibility`, `tailwind` | wb-expert-user-experience-researcher, design reviewer, testing-accessibility-auditor |
| Motion | `animation`, `motion`, `micro-interaction` | design reviewer |
| Realtime | `supabase-realtime`, `react-query` | silent-failure-hunter |
| MCP tools | `mcp-server-patterns`, `mcp-builder` | security-auditor |
| Sessions / broadcast | `ilwir-session-broadcaster` (repo) | – |
| Marketplace xlsx | `xlsx`, `spreadsheet`, `openpyxl`, `exceljs` | – |
| WhatsApp / email / push | `whatsapp`, `email`, `fcm`, `push`, `compliance` | security-auditor |
| SEO / JSON-LD | `seo`, `structured-data` | – |
| Review (Phase C) | `code-review`, `receiving-code-review`, `security-review`, `speckit-converge`, `spec-analyze` (repo) | code-reviewer, security-auditor, silent-failure-hunter |
| Live testing (Phase D) | `webapp-testing`, `frontend-lighthouse`, `design-persona-walkthrough`, `testsprite-verify` (repo) | wb-expert-webapp-testing-expert, testing-accessibility-auditor |

## 3. Expert consult protocol (cheap and fast)
For P0 tasks (money, RLS, migrations, auth) launch one expert sub-agent with: the task block, the diff, and the question "what breaks in production?". Apply only findings that cite a file/line. Record `expert: <name> → <n> findings, <m> applied` in the lane file.
