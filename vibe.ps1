# vibe.ps1
# The Ultimate Claude -> Lovable Vibe Coding Workflow

Clear-Host
Write-Host "==========================================================" -ForegroundColor Magenta
Write-Host "            CLAUDE VIBE CODING MODE (TO LOVABLE)          " -ForegroundColor Magenta
Write-Host "==========================================================" -ForegroundColor Magenta
Write-Host "Type your feature request below. Claude will build it,"
Write-Host "test it, and push it straight to Lovable!"
Write-Host "----------------------------------------------------------"

$VibePrompt = Read-Host "What do you want to build? (or press Enter for interactive mode)"

# 1. Run Claude
if ([string]::IsNullOrWhiteSpace($VibePrompt)) {
    Write-Host "`n[1/4] Starting Claude in Interactive Mode..." -ForegroundColor Cyan
    claude
} else {
    Write-Host "`n[1/4] Sending your vibe to Claude..." -ForegroundColor Cyan
    claude -p $VibePrompt
}

Write-Host "`n[2/4] Claude finished! Running strict validations..." -ForegroundColor Yellow

# 2. Validate
$validationFailed = $false
Write-Host "-> Running Linter..."
npx eslint .
if ($LASTEXITCODE -ne 0) { $validationFailed = $true }

if (-not $validationFailed) {
    Write-Host "-> Running Typechecker..."
    npx tsc --noEmit
    if ($LASTEXITCODE -ne 0) { $validationFailed = $true }
}

# 3. Auto-fix or Push
if ($validationFailed) {
    Write-Host "`n[!] Validations failed. Waking Claude back up to fix its own mess..." -ForegroundColor Red
    $shortPrompt = "The build failed. Please run 'npx eslint .' and 'npx tsc --noEmit' to see the errors, fix them, and ensure it builds cleanly."
    claude -p $shortPrompt --permission-mode acceptEdits
    Write-Host "`n[!] Fix complete. Please run .\vibe.ps1 again to push!" -ForegroundColor Yellow
} else {
    Write-Host "`n[3/4] Code is flawless! Committing changes..." -ForegroundColor Green
    git add -A
    git commit -m "feat(vibe): coded by Claude" | Out-Null
    
    Write-Host "[4/4] Pushing to GitHub (Lovable will auto-sync this!)..." -ForegroundColor Cyan
    git push origin main
    
    Write-Host "`n==========================================================" -ForegroundColor Magenta
    Write-Host " SUCCESS! Go check Lovable, your new code is there!       " -ForegroundColor Magenta
    Write-Host "==========================================================" -ForegroundColor Magenta
}
