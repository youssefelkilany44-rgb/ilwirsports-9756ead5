# Metadata-only offline inventory for owner-authorized Windows skill folders.
# Never mirror SKILL.md bodies, local credentials, hidden files, or third-party prompt personas.
[CmdletBinding()]
param(
  [string]$SkillsRoot = 'C:\Users\joo\.claude\skills',
  [string]$OutputPath = 'docs/agents/PC_SKILLS_CATALOG.md'
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $SkillsRoot -PathType Container)) {
  throw "Local skills root not found. Use -SkillsRoot on the authorized owner's PC."
}
$entries = New-Object System.Collections.Generic.List[string]
$hasSkill = 0
$folders = @(Get-ChildItem -LiteralPath $SkillsRoot -Directory -Force:$false | Sort-Object Name)
foreach ($folder in $folders) {
  $file = Join-Path $folder.FullName 'SKILL.md'
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { continue }
  $hasSkill++
  # Only the first 35 lines, front matter. Do not collect or publish skill bodies.
  try { $lines = @(Get-Content -LiteralPath $file -Encoding UTF8 -TotalCount 35 -ErrorAction Stop) }
  catch { continue }
  $desc = ''
  if ($lines.Count -gt 2 -and $lines[0].Trim() -eq '---') {
    for ($j=1; $j -lt $lines.Count; $j++) {
      $line = [string]$lines[$j]
      if ($line.Trim() -eq '---') { break }
      if ($line -match '^description\s*:\s*(.*)$') {
        $raw = ([string]$Matches[1]).Trim().Trim('"').Trim("'")
        if ($raw -in @('|','>-','>','|-')) {
          $extra = @()
          for ($k=$j+1; $k -lt [Math]::Min($j+5,$lines.Count); $k++) {
            if ([string]$lines[$k] -match '^\s{2,}\S') { $extra += ([string]$lines[$k]).Trim() } else { break }
          }
          $raw = ($extra -join ' ')
        }
        $desc = $raw
        break
      }
    }
  }
  if (-not $desc) { $desc = '(No one-line YAML description; inspect local SKILL.md)' }
  # Never copy secrets, unbounded prompts, HTML, or raw vendor text into the repo.
  $desc = ($desc -replace '[\x00-\x1F\x7F|<>\[\]]',' ' -replace '\s+',' ').Trim()
  if ($desc -match '(?i)(api[_-]?key\s*=|sk-[A-Za-z0-9]{12,}|bearer\s+[A-Za-z0-9])') { $desc = '(metadata withheld: potential secret)' }
  if ($desc.Length -gt 180) { $desc = $desc.Substring(0,177) + '...' }
  $name = ($folder.Name -replace '\|','-' -replace '\]','')
  $entries.Add('| ' + $name + ' | ' + $desc + ' |')
}
$header = @(
  '# Owner Windows PC - installed skill metadata catalog',
  '',
  'Snapshot generated from the owner-authorized PC. Local-only root: `C:\Users\joo\.claude\skills`.',
  'This file contains ONLY skill folder names and a bounded one-line description from YAML front matter. Vendor prompt bodies, full SKILL.md contents, secrets, binary assets and local credentials are NOT synced. The cloud cannot execute an owner-PC skill when the PC is offline or no authorized desktop connection exists.',
  '',
  "Folders found: $($folders.Count). SKILL.md files recognized: $hasSkill. Table rows: $($entries.Count).",
  '',
  '| Skill folder (read `SKILL.md` locally) | Description (unverified third-party metadata) |',
  '| --- | --- |'
)
$final = ($header + $entries.ToArray()) -join "`n"
$folderOut = Split-Path -Parent $OutputPath
if ($folderOut -and -not (Test-Path -LiteralPath $folderOut)) { New-Item -ItemType Directory -Force -Path $folderOut | Out-Null }
[System.IO.File]::WriteAllText((Join-Path (Get-Location).Path $OutputPath),$final + "`n",[System.Text.UTF8Encoding]::new($false))
Write-Output "Read $hasSkill SKILL.md metadata records; wrote $OutputPath"
