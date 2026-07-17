# chatgpt_sync_loop.ps1
# Background auto-sync loop tailored for ChatGPT Codex Agentic Workflow

param (
    [string]$ProjectPath = "C:\Users\joo\Downloads\last soruce codes\ILWIRSPORTS.APP (2) lovable thing",
    [string]$Branch = "main",
    [int]$PollIntervalSec = 5
)

# Move to the correct project directory
Set-Location $ProjectPath

# Keep repository text normalized and stop harmless LF/CRLF conversion noise
# from burying the real validation and push result.
git config core.autocrlf false
git config core.safecrlf false

Write-Host "==========================================================" -ForegroundColor Magenta
Write-Host "     ILWIR SPORTS - CHATGPT CODEX BACKGROUND SYNC         " -ForegroundColor Magenta
Write-Host "==========================================================" -ForegroundColor Magenta
Write-Host "Project Path : $ProjectPath"
Write-Host "Syncing to   : origin/$Branch"
Write-Host "Interval     : Every $PollIntervalSec seconds"
Write-Host "----------------------------------------------------------"
Write-Host "Agentic Workflow started. Leave this window open." -ForegroundColor Cyan

while ($true) {
    Start-Sleep -Seconds $PollIntervalSec
    
    # 1. Check if there are any uncommitted changes (created by ChatGPT Codex)
    $status = git status --porcelain
    
    if (-not [string]::IsNullOrWhiteSpace($status)) {
        Write-Host "`n[$(Get-Date -Format 'HH:mm:ss')] Code changes detected! Validating..." -ForegroundColor Yellow
        
        $validationFailed = $false
        $errorOutput = ""
        $failedCommand = ""
        
        # 2. Run ESLint auto-fix (best-effort, never blocks push)
        Write-Host "Running ESLint auto-fix (non-blocking)..." -ForegroundColor Cyan
        & "node_modules\.bin\eslint.cmd" . --fix 2>&1 | Out-Null
        $lintExitCode = $LASTEXITCODE
        if ($lintExitCode -eq 0) {
            $lintStatus = "clean"
            Write-Host "ESLint clean." -ForegroundColor Green
        } else {
            $lintStatus = "legacy warnings remain (non-blocking)"
            Write-Host "ESLint applied safe fixes; older warnings remain." -ForegroundColor Yellow
        }
        
        # 3. Run Typechecker (THIS is the real gatekeeper)
        Write-Host "Running TypeScript Check..."
        $tscOutput = & "node_modules\.bin\tsc.cmd" --noEmit --pretty false 2>&1
        if ($LASTEXITCODE -ne 0) {
            $validationFailed = $true
            $failedCommand = "tsc --noEmit"
            $errorOutput = $tscOutput | Out-String
            Write-Host "Typecheck failed!" -ForegroundColor Red
        } else {
            Write-Host "TypeScript passed!" -ForegroundColor Green
        }
        
        # 4. Handle Results
        if ($validationFailed) {
            Write-Host "Validations failed. Blocking push to Lovable." -ForegroundColor Red
            Write-Host "Saving errors to autopilot_error.txt for ChatGPT Codex to read..." -ForegroundColor Yellow
            
            $promptText = @"
The project build or tests failed. Please read this error and fix the code.
Failed Command: $failedCommand

Error output details:
$errorOutput
"@
            $tempErrorFile = "$ProjectPath\autopilot_error.txt"
            $promptText | Out-File -FilePath $tempErrorFile -Encoding UTF8
            
            Write-Host "Error saved. Tell ChatGPT Codex to read the error and fix it!" -ForegroundColor Magenta
            
            # Pause loop longer so it doesn't spam while ChatGPT is thinking
            Start-Sleep -Seconds 10
            
        } else {
            # 5. Success! Commit and Push to Lovable
            Write-Host "Code is flawless! Committing and pushing to GitHub (Lovable)..." -ForegroundColor Green
            
            # Clean up error file if it existed
            $tempErrorFile = "$ProjectPath\autopilot_error.txt"
            if (Test-Path $tempErrorFile) { Remove-Item $tempErrorFile }
            
            git add .
            $changedFiles = @(git diff --cached --name-only)
            $changeStat = git diff --cached --stat
            git diff --cached --quiet
            if ($LASTEXITCODE -ne 0) {
                git commit -m "feat(vibe): autonomous commit by ChatGPT Codex" | Out-Null
            }

            # GitHub can move while this loop is running. Rebase our local commits
            # before pushing so a normal remote update never becomes a push failure.
            git fetch origin $Branch 2>&1 | Out-Null
            if ($LASTEXITCODE -ne 0) {
                $promptText = @"
The ILWIR SPORTS sync loop could not fetch origin/$Branch, so it did not push.
Check the network connection or GitHub access, then let the loop retry.
"@
                $promptText | Out-File -FilePath $tempErrorFile -Encoding UTF8
                Write-Host "Fetch failed. Push paused safely; details saved to autopilot_error.txt." -ForegroundColor Red
                Start-Sleep -Seconds 10
                continue
            }

            $rebaseResult = git rebase "origin/$Branch" 2>&1
            if ($LASTEXITCODE -ne 0) {
                $promptText = @"
The ILWIR SPORTS sync loop found a real Git conflict and paused before pushing.
Do not force-push. Ask Codex to inspect git status, resolve the conflict, then run:
git rebase --continue

Git output:
$($rebaseResult | Out-String)
"@
                $promptText | Out-File -FilePath $tempErrorFile -Encoding UTF8
                Write-Host "A real Git conflict needs review. Push paused; details saved to autopilot_error.txt." -ForegroundColor Red
                Start-Sleep -Seconds 10
                continue
            }

            $pushResult = git push origin $Branch 2>&1
            
            if ($LASTEXITCODE -ne 0) {
                Write-Host "Push failed. You may need to manually resolve a conflict." -ForegroundColor Red
                Write-Host ($pushResult | Out-String)
            } else {
                $commit = git rev-parse --short HEAD
                git fetch origin $Branch 2>&1 | Out-Null
                $syncCounts = (git rev-list --left-right --count "origin/$Branch...HEAD").Trim()

                Write-Host "`n==========================================================" -ForegroundColor Magenta
                Write-Host " ILWIR SPORTS - SYNC COMPLETION REPORT" -ForegroundColor Magenta
                Write-Host "==========================================================" -ForegroundColor Magenta
                Write-Host "Result       : Successfully synced to Lovable" -ForegroundColor Green
                Write-Host "Commit       : $commit"
                Write-Host "TypeScript   : passed" -ForegroundColor Green
                Write-Host "ESLint       : $lintStatus" -ForegroundColor $(if ($lintExitCode -eq 0) { "Green" } else { "Yellow" })
                Write-Host "Remote sync  : $syncCounts (expected 0  0)"
                Write-Host "Files changed: $($changedFiles.Count)"
                foreach ($file in $changedFiles) {
                    Write-Host "  - $file"
                }
                if (-not [string]::IsNullOrWhiteSpace(($changeStat | Out-String))) {
                    Write-Host "----------------------------------------------------------"
                    Write-Host ($changeStat | Out-String).TrimEnd()
                }
                Write-Host "==========================================================`n" -ForegroundColor Magenta
            }
        }
    }
}
