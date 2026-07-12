# lovable_git_autopilot.ps1
# Autopilot script to synchronize local workspace with Lovable cloud via GitHub.
#
# Usage:
#   .\lovable_git_autopilot.ps1 -ProjectPath "C:\Users\joo\Downloads\ILWIR_ALL_IN_ONE\last one and for all" -PollIntervalSec 15
#   .\lovable_git_autopilot.ps1 -DryRun

param (
    [string]$ProjectPath = "C:\Users\joo\Downloads\last soruce codes\ILWIRSPORTS.APP (2) lovable thing",
    [string]$Branch = "main",
    [int]$PollIntervalSec = 15,
    [switch]$RunTests,
    [switch]$RunLint,
    [switch]$RunTypecheck,
    [switch]$DryRun
)

# Set defaults for validation flags if none specified
if (-not $RunTests.IsPresent -and -not $RunLint.IsPresent -and -not $RunTypecheck.IsPresent) {
    $RunTests = $true
    $RunLint = $true
    $RunTypecheck = $true
}

Clear-Host
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "         ILWIR SPORTS - LOVABLE GIT AUTOPILOT            " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Project Path : $ProjectPath"
Write-Host "Target Branch: $Branch"
Write-Host "Poll Interval: $PollIntervalSec seconds"
Write-Host "Validations  : Lint=$RunLint, Typecheck=$RunTypecheck, Tests=$RunTests"
if ($DryRun) { Write-Host "MODE         : DRY RUN" -ForegroundColor Yellow }
Write-Host "----------------------------------------------------------"

if (-not (Test-Path $ProjectPath)) {
    Write-Error "Project path does not exist: $ProjectPath"
    exit 1
}

# Resolve target path to absolute path
$AbsoluteProjectPath = (Get-Item $ProjectPath).FullName

# Function to run command inside project directory
function Invoke-ProjectCommand {
    param (
        [string]$Command,
        [string]$Arguments = ""
    )
    $originalLocation = Get-Location
    try {
        Set-Location $AbsoluteProjectPath
        if ($Arguments -eq "") {
            Invoke-Expression $Command
        } else {
            Start-Process -FilePath $Command -ArgumentList $Arguments -NoNewWindow -Wait -PassThru
        }
    } finally {
        Set-Location $originalLocation
    }
}

# Check if git is installed
$gitCheck = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitCheck) {
    Write-Error "Git is not installed or not in the PATH."
    exit 1
}

# Check if claude (Claude Code) is installed
$claudeCheck = Get-Command claude -ErrorAction SilentlyContinue
if (-not $claudeCheck) {
    Write-Host "Warning: 'claude' (Claude Code) CLI was not found in user path." -ForegroundColor Yellow
}

# Check if it's a Git repo
$gitStatus = Invoke-ProjectCommand "git status"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Initializing git repository in $AbsoluteProjectPath..." -ForegroundColor Cyan
    Invoke-ProjectCommand "git init"
    Invoke-ProjectCommand "git checkout -b $Branch"
}

Write-Host "Autopilot started. Press Ctrl+C to terminate." -ForegroundColor Cyan

while ($true) {
    $currentTime = Get-Date -Format "HH:mm:ss"
    Write-Host "[$currentTime] Fetching remote changes..." -ForegroundColor DarkGray
    
    if ($DryRun) {
        Write-Host "[$currentTime] [DryRun] Polling remote and running checks..." -ForegroundColor Yellow
        Start-Sleep -Seconds $PollIntervalSec
        continue
    }

    # Fetch remote changes
    Invoke-ProjectCommand "git fetch origin $Branch"
    
    # Check if local is behind remote
    $localCommit = (Invoke-ProjectCommand "git rev-parse HEAD").Trim()
    $remoteCommit = (Invoke-ProjectCommand "git rev-parse origin/$Branch").Trim()
    $baseCommit = (Invoke-ProjectCommand "git merge-base HEAD origin/$Branch").Trim()

    if ($localCommit -eq $remoteCommit) {
        # Up to date, no action needed
    }
    elseif ($localCommit -eq $baseCommit) {
        Write-Host "[$currentTime] Local is behind origin/$Branch. Pulling updates..." -ForegroundColor Cyan
        Invoke-ProjectCommand "git pull --rebase origin $Branch"
        
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[$currentTime] Git pull failed. Conflict detected? Please resolve manually." -ForegroundColor Red
            Start-Sleep -Seconds $PollIntervalSec
            continue
        }
        
        Write-Host "[$currentTime] Code updated successfully. Running validations..." -ForegroundColor Green
        
        $validationFailed = $false
        $failedCommand = ""
        $errorOutput = ""
        
        # 1. Run Lint
        if ($RunLint) {
            Write-Host "[$currentTime] Running linter..." -ForegroundColor Gray
            $lintResult = Invoke-ProjectCommand "npx eslint . 2>&1"
            if ($LASTEXITCODE -ne 0) {
                $validationFailed = $true
                $failedCommand = "npx eslint ."
                $errorOutput = $lintResult -join "`n"
                Write-Host "[$currentTime] Linter failed!" -ForegroundColor Red
            }
        }
        
        # 2. Run Typecheck
        if (-not $validationFailed -and $RunTypecheck) {
            Write-Host "[$currentTime] Running typecheck..." -ForegroundColor Gray
            $typecheckResult = Invoke-ProjectCommand "npx tsc --noEmit 2>&1"
            if ($LASTEXITCODE -ne 0) {
                $validationFailed = $true
                $failedCommand = "npx tsc --noEmit"
                $errorOutput = $typecheckResult -join "`n"
                Write-Host "[$currentTime] Typecheck failed!" -ForegroundColor Red
            }
        }
        
        # 3. Run Tests
        if (-not $validationFailed -and $RunTests) {
            Write-Host "[$currentTime] Running tests..." -ForegroundColor Gray
            $testResult = Invoke-ProjectCommand "npx vitest run 2>&1"
            if ($LASTEXITCODE -ne 0) {
                $validationFailed = $true
                $failedCommand = "npx vitest run"
                $errorOutput = $testResult -join "`n"
                Write-Host "[$currentTime] Tests failed!" -ForegroundColor Red
            }
        }
        
        # Trigger Claude Code if validation failed
        if ($validationFailed) {
            Write-Host "[$currentTime] Launching Claude Code to fix failures..." -ForegroundColor Yellow
            
            $promptText = @"
The project build or tests failed after pulling Lovable cloud changes.
Failed Command: $failedCommand

Error output details:
$errorOutput
"@
            # Write error to a file to avoid Windows max command length limits
            $tempErrorFile = "$AbsoluteProjectPath\autopilot_error.txt"
            $promptText | Out-File -FilePath $tempErrorFile -Encoding UTF8
            
            # Run Claude in non-interactive print mode with auto-permissions
            $originalLocation = Get-Location
            try {
                Set-Location $AbsoluteProjectPath
                $shortPrompt = "The project build or tests failed. I have saved the exact error logs to autopilot_error.txt. Please read autopilot_error.txt, analyze the codebase, edit the appropriate files to fix the failures, and verify that the build/lint passes. Do not stop until it is fully resolved."
                claude -p $shortPrompt --permission-mode acceptEdits
                if (Test-Path $tempErrorFile) { Remove-Item $tempErrorFile }
            } finally {
                Set-Location $originalLocation
            }
            
            Write-Host "[$currentTime] Claude Code run completed. Re-running validations..." -ForegroundColor Cyan
            
            # Re-verify
            $reVerifyFailed = $false
            if ($RunLint) {
                $null = Invoke-ProjectCommand "npx eslint ."
                if ($LASTEXITCODE -ne 0) { $reVerifyFailed = $true }
            }
            if (-not $reVerifyFailed -and $RunTypecheck) {
                $null = Invoke-ProjectCommand "npx tsc --noEmit"
                if ($LASTEXITCODE -ne 0) { $reVerifyFailed = $true }
            }
            if (-not $reVerifyFailed -and $RunTests) {
                $null = Invoke-ProjectCommand "npx vitest run"
                if ($LASTEXITCODE -ne 0) { $reVerifyFailed = $true }
            }
            
            if (-not $reVerifyFailed) {
                Write-Host "[$currentTime] Failures successfully fixed! Committing changes..." -ForegroundColor Green
                Invoke-ProjectCommand "git add -A"
                Invoke-ProjectCommand "git commit -m 'style(autopilot): auto-fix lint/test failures after Lovable pull'"
                Invoke-ProjectCommand "git push origin $Branch"
                Write-Host "[$currentTime] Pushed fixes back to origin." -ForegroundColor Green
            } else {
                Write-Host "[$currentTime] Claude Code was unable to automatically resolve all errors. Manual intervention required." -ForegroundColor Red
            }
        } else {
            Write-Host "[$currentTime] All validations passed successfully." -ForegroundColor Green
        }
    }
    elseif ($remoteCommit -eq $baseCommit) {
        # Local is ahead of remote. We can push if there are commits.
        Write-Host "[$currentTime] Local has unpushed changes. Pushing to origin..." -ForegroundColor Cyan
        Invoke-ProjectCommand "git push origin $Branch"
    }
    else {
        Write-Host "[$currentTime] Warning: Local and Remote branches have diverged. Manual rebase required." -ForegroundColor Yellow
    }

    Start-Sleep -Seconds $PollIntervalSec
}
