# Deploy study-first to every agent on this machine.
# One skill, one name. Re-runnable; touches only its own files.
#
# Known roots are listed explicitly; anything else matching a "skills" folder
# under a dot-config directory is picked up by discovery, so a newly installed
# agent gets the skill without editing this file.

$ErrorActionPreference = 'Continue'
$skill = 'C:\Users\joo\.claude\skills\study-first\SKILL.md'
$cmd = 'C:\Users\joo\.claude\commands\study-first.md'

$skillRoots = @(
    'C:\Users\joo\.claude\skills'          # Claude Code
    'C:\Users\joo\.codex\skills'           # Codex CLI
    'C:\Users\joo\.gemini\config\skills'   # Gemini CLI / Antigravity
    'C:\Users\joo\ecc\skills'              # ECC system
    'C:\Users\joo\.opencode\skills'        # OpenCode
    'C:\Users\joo\.cursor\skills'          # Cursor
    'C:\Users\joo\.windsurf\skills'        # Windsurf
    'C:\Users\joo\.cline\skills'           # Cline
    'C:\Users\joo\.roo\skills'             # Roo Code
    'C:\Users\joo\.continue\skills'        # Continue
)

$cmdRoots = @(
    'C:\Users\joo\.claude\commands'
    'C:\Users\joo\ecc\commands'
    'C:\Users\joo\.codex\commands'
    'C:\Users\joo\.opencode\command'
)

# Discovery: any other agent that keeps a top-level "skills" folder.
Write-Host "=== discovering agent skill roots ==="
$found = Get-ChildItem 'C:\Users\joo' -Directory -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like '.*' } |
    ForEach-Object { Join-Path $_.FullName 'skills' } |
    Where-Object { Test-Path $_ }
foreach ($f in $found) {
    if ($skillRoots -notcontains $f) {
        $skillRoots += $f
        "  discovered $f"
    }
}
if (-not $found) { "  (none beyond the known list)" }

Write-Host "`n=== skills ==="
$installed = 0
foreach ($root in $skillRoots) {
    if (-not (Test-Path $root)) { "  skip   $root (agent not installed)"; continue }
    $dest = Join-Path $root 'study-first'
    New-Item -ItemType Directory -Force $dest | Out-Null
    $target = Join-Path $dest 'SKILL.md'
    if ((Resolve-Path $skill).Path -ne $target) { Copy-Item $skill $target -Force }
    if (Test-Path $target) { "  OK     $target"; $installed++ }
}

Write-Host "`n=== slash commands ==="
foreach ($root in $cmdRoots) {
    if (-not (Test-Path $root)) { "  skip   $root (not present)"; continue }
    $target = Join-Path $root 'study-first.md'
    if ((Resolve-Path $cmd).Path -ne $target) { Copy-Item $cmd $target -Force }
    if (Test-Path $target) { "  OK     $target"; $installed++ }
}

Write-Host "`n=== verify ==="
foreach ($root in $skillRoots) {
    $f = Join-Path $root 'study-first\SKILL.md'
    if (Test-Path $f) {
        $b = [IO.File]::ReadAllBytes($f)
        $bom = ($b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
        $ok = (Select-String -Path $f -Pattern 'LIVE RESEARCH CONSOLE' -Quiet)
        "  {0,-52} BOM={1,-6} console={2}" -f $f.Replace('C:\Users\joo\', ''), $bom, $ok
    }
}
Write-Host "`n  $installed files installed"
