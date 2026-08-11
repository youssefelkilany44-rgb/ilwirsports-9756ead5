# ILWIR SPORTS validated multi-agent Git sync loop.
# All agents may edit this worktree; this process is the only Git writer.

param (
    [string]$ProjectPath = $PSScriptRoot,
    [string]$Branch = "main",
    [int]$PollIntervalSec = 5,
    [int]$SettleIntervalSec = 3,
    [switch]$SmokeTest
)

$ErrorActionPreference = "Stop"
$mutex = [Threading.Mutex]::new($false, "Global\ILWIRSportsGitSync")
$hasMutex = $false

function Write-AutopilotError {
    param([string]$Message)
    $Message | Out-File -LiteralPath (Join-Path $ProjectPath "autopilot_error.txt") -Encoding utf8
}

function Get-ChangedFiles {
    @(git status --porcelain=v1 | ForEach-Object {
        if ($_.Length -gt 3) { $_.Substring(3).Trim('"') }
    } | Where-Object { $_ -and $_ -ne 'autopilot_error.txt' })
}

function Test-SensitiveChanges {
    param([string[]]$Files)
    @($Files | Where-Object {
        $_ -match '(^|/)(\.env($|\.)|.*\.(pem|key|p12|pfx)$|secrets?\.)'
    })
}

function Invoke-GitCapture {
    param([string[]]$Arguments)

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = @(& git @Arguments 2>&1)
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }

    [pscustomobject]@{
        ExitCode = $exitCode
        Output = $output
    }
}

try {
    $hasMutex = $mutex.WaitOne(0)
    if (-not $hasMutex) {
        Write-Host "ILWIR SPORTS sync is already running. This window will close safely." -ForegroundColor Yellow
        exit 0
    }

    if (-not (Test-Path -LiteralPath (Join-Path $ProjectPath ".git"))) {
        throw "ProjectPath is not an ILWIR SPORTS Git worktree: $ProjectPath"
    }

    Set-Location -LiteralPath $ProjectPath
    git config core.autocrlf false
    git config core.safecrlf false

    $remote = (git remote get-url origin).Trim()
    if ($remote -notmatch 'youssefelkilany44-rgb/ilwirsports-d9235bc6(\.git)?$') {
        throw "Unexpected Git remote: $remote"
    }

    Write-Host "==========================================================" -ForegroundColor Magenta
    Write-Host "       ILWIR SPORTS - VALIDATED MULTI-AGENT SYNC          " -ForegroundColor Magenta
    Write-Host "==========================================================" -ForegroundColor Magenta
    Write-Host "Worktree     : $ProjectPath"
    Write-Host "Remote       : origin/$Branch"
    Write-Host "Git writer   : single instance (all agents share it)"
    Write-Host "Validation   : changed-file ESLint + TypeScript"
    Write-Host "----------------------------------------------------------"

    if ($SmokeTest) {
        Write-Host "Smoke test   : PASS (worktree, remote, and single-writer lock verified)" -ForegroundColor Green
        exit 0
    }

    $lastStatus = ""
    while ($true) {
        Start-Sleep -Seconds $PollIntervalSec
        $status = (git status --porcelain=v1 | Out-String).Trim()
        if ([string]::IsNullOrWhiteSpace($status)) {
            $ahead = Invoke-GitCapture -Arguments @("rev-list", "--count", "origin/$Branch..HEAD")
            if ($ahead.ExitCode -eq 0 -and [int]($ahead.Output | Select-Object -Last 1) -gt 0) {
                $pendingPush = Invoke-GitCapture -Arguments @("push", "origin", $Branch)
                if ($pendingPush.ExitCode -ne 0) {
                    Write-AutopilotError "Pending validated commit could not be pushed.`n`n$($pendingPush.Output | Out-String)"
                    Write-Host "Pending commit push failed. The loop will retry." -ForegroundColor Red
                    continue
                }

                Remove-Item -LiteralPath (Join-Path $ProjectPath "autopilot_error.txt") -ErrorAction SilentlyContinue
                Write-Host "Pending validated commit pushed to GitHub. Verify Lovable separately." -ForegroundColor Green
            }

            $lastStatus = ""
            continue
        }

        if ($status -ne $lastStatus) {
            $lastStatus = $status
            Start-Sleep -Seconds $SettleIntervalSec
            continue
        }

        $changedFiles = Get-ChangedFiles
        $sensitive = Test-SensitiveChanges -Files $changedFiles
        if ($sensitive.Count -gt 0) {
            Write-AutopilotError "Sync blocked: sensitive file candidates must be reviewed manually:`n$($sensitive -join "`n")"
            Write-Host "Sensitive file candidate detected. Push blocked safely." -ForegroundColor Red
            Start-Sleep -Seconds 15
            continue
        }

        Write-Host "`n[$(Get-Date -Format 'HH:mm:ss')] Stable changes detected. Validating..." -ForegroundColor Yellow
        $lintFiles = @($changedFiles | Where-Object { $_ -match '\.(cjs|js|jsx|mjs|ts|tsx)$' -and (Test-Path -LiteralPath $_) })
        $lintStatus = "not needed"
        if ($lintFiles.Count -gt 0) {
            Write-Host "Running ESLint on $($lintFiles.Count) changed source file(s)..." -ForegroundColor Cyan
            & node "node_modules\eslint\bin\eslint.js" @lintFiles
            if ($LASTEXITCODE -ne 0) {
                Write-AutopilotError "Validation failed: ESLint reported errors in changed files. Run the focused lint command shown in this terminal."
                Write-Host "ESLint failed. Push blocked." -ForegroundColor Red
                Start-Sleep -Seconds 15
                continue
            }
            $lintStatus = "passed"
        }

        Write-Host "Running TypeScript..." -ForegroundColor Cyan
        $tscOutput = & node "node_modules\typescript\bin\tsc" --noEmit --pretty false 2>&1
        if ($LASTEXITCODE -ne 0) {
            Write-AutopilotError "Validation failed: tsc --noEmit`n`n$($tscOutput | Out-String)"
            Write-Host "TypeScript failed. Push blocked." -ForegroundColor Red
            Start-Sleep -Seconds 15
            continue
        }

        Remove-Item -LiteralPath (Join-Path $ProjectPath "autopilot_error.txt") -ErrorAction SilentlyContinue
        git add -A
        $stagedFiles = @(git diff --cached --name-only)
        git diff --cached --quiet
        if ($LASTEXITCODE -eq 0) {
            $lastStatus = ""
            continue
        }

        $commitResult = Invoke-GitCapture -Arguments @("commit", "-m", "chore(sync): validated multi-agent changes")
        if ($commitResult.ExitCode -ne 0) {
            Write-AutopilotError "Commit failed after validation.`n`n$($commitResult.Output | Out-String)"
            Write-Host "Commit failed. Push paused safely." -ForegroundColor Red
            continue
        }

        $fetchResult = Invoke-GitCapture -Arguments @("fetch", "origin", $Branch)
        if ($fetchResult.ExitCode -ne 0) {
            Write-AutopilotError "Sync paused: could not fetch origin/$Branch. Check network or GitHub access."
            Write-Host "Fetch failed. Push paused safely." -ForegroundColor Red
            continue
        }

        $rebaseResult = Invoke-GitCapture -Arguments @("rebase", "origin/$Branch")
        if ($rebaseResult.ExitCode -ne 0) {
            Write-AutopilotError "Sync paused on a real Git conflict. Do not force-push.`n`n$($rebaseResult.Output | Out-String)"
            Write-Host "Rebase conflict. Push paused for review." -ForegroundColor Red
            continue
        }

        $pushResult = Invoke-GitCapture -Arguments @("push", "origin", $Branch)
        if ($pushResult.ExitCode -ne 0) {
            Write-AutopilotError "Push failed after validation.`n`n$($pushResult.Output | Out-String)"
            Write-Host "Push failed. Details saved to autopilot_error.txt." -ForegroundColor Red
            continue
        }

        $commit = (git rev-parse --short HEAD).Trim()
        Write-Host "`n==========================================================" -ForegroundColor Magenta
        Write-Host " ILWIR SPORTS - SYNC COMPLETION REPORT" -ForegroundColor Magenta
        Write-Host "==========================================================" -ForegroundColor Magenta
        Write-Host "Result       : Successfully pushed to GitHub" -ForegroundColor Green
        Write-Host "Lovable      : Verify the project commit/deployment separately" -ForegroundColor Yellow
        Write-Host "Commit       : $commit"
        Write-Host "TypeScript   : passed" -ForegroundColor Green
        Write-Host "ESLint       : $lintStatus" -ForegroundColor Green
        Write-Host "Files changed: $($stagedFiles.Count)"
        $stagedFiles | ForEach-Object { Write-Host "  - $_" }
        Write-Host "==========================================================`n" -ForegroundColor Magenta
        $lastStatus = ""
    }
}
catch {
    Write-Host "Sync launcher stopped: $($_.Exception.Message)" -ForegroundColor Red
    Write-AutopilotError "Sync launcher stopped:`n$($_.Exception.Message)`n`n$($_.InvocationInfo.PositionMessage)`n$($_.ScriptStackTrace)"
    exit 1
}
finally {
    if ($hasMutex) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
