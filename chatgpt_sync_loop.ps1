# chatgpt_sync_loop.ps1
# Background auto-sync loop tailored for ChatGPT Codex Agentic Workflow

param (
    [string]$ProjectPath = "C:\Users\joo\Downloads\last soruce codes\ILWIRSPORTS.APP (2) lovable thing",
    [string]$Branch = "main",
    [int]$PollIntervalSec = 15
)

# Move to the correct project directory
Set-Location $ProjectPath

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
        
        # 2. Run Linter
        Write-Host "Running ESLint..."
        $lintOutput = npx eslint . 2>&1
        if ($LASTEXITCODE -ne 0) {
            $validationFailed = $true
            $failedCommand = "npx eslint ."
            $errorOutput = $lintOutput | Out-String
            Write-Host "Linter failed!" -ForegroundColor Red
        }
        
        # 3. Run Typechecker (if Linter passed)
        if (-not $validationFailed) {
            Write-Host "Running TypeScript Check..."
            $tscOutput = & "node_modules\.bin\tsc.cmd" --noEmit --pretty false 2>&1
            if ($LASTEXITCODE -ne 0) {
                $validationFailed = $true
                $failedCommand = "tsc --noEmit"
                $errorOutput = $tscOutput | Out-String
                Write-Host "Typecheck failed!" -ForegroundColor Red
            }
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
            git commit -m "feat(vibe): autonomous commit by ChatGPT Codex" | Out-Null
            $pushResult = git push origin $Branch 2>&1
            
            if ($LASTEXITCODE -ne 0) {
                Write-Host "Push failed. You may need to manually resolve a conflict." -ForegroundColor Red
                Write-Host ($pushResult | Out-String)
            } else {
                Write-Host "Successfully synced to Lovable!" -ForegroundColor Magenta
            }
        }
    }
}
