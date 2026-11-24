param(
  [switch]$FocusedOnly
)
$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '..'))
$env:NODE_OPTIONS='--max-old-space-size=8192'
$sha = (git rev-parse HEAD).Trim()
$started = Get-Date -Format o
Write-Host "ILWIR offline release gate for $sha"
$checks = @()
function Invoke-Checked([string]$Label, [string]$Executable, [string[]]$Arguments) {
  Write-Host "RUN $Label"
  & $Executable @Arguments
  $exitCode = $LASTEXITCODE
  $script:checks += [pscustomobject]@{ name=$Label; exit_code=$exitCode }
  if ($exitCode -ne 0) { throw "$Label failed (exit $exitCode). No merge or deploy." }
}
Invoke-Checked "git-diff-check" "git" @("diff","--check")
if (-not $FocusedOnly) {
  Invoke-Checked "full-protected-gate" "node" @("scripts/pre-push-main-guard.cjs")
}
Invoke-Checked "spec037-merchant-mcp" "node" @(
  "node_modules/vitest/vitest.mjs", "run",
  "src/test/037-mcp-inline-digital-asset.test.ts",
  "src/test/037-mcp-free-digital-readiness.test.ts",
  "src/test/037-agent3-import-jobs.test.ts",
  "src/test/037-agent3-marketplace-category.test.ts"
)
Write-Host "OFFLINE_GATE_PASS $sha"
$receipt = [pscustomobject]@{
  sha=$sha; started_at=$started; finished_at=(Get-Date -Format o);
  source="local Windows verified PC"; live_accepted=$false; checks=$checks
}
$log = 'D:/app/ilwirsports2/_qa'
New-Item -Path $log -ItemType Directory -Force | Out-Null
$receipt | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $log "spec037-ci-$sha.json") -Encoding UTF8
