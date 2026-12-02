# Double-click: full localhost demo (Postgres, Redis, seeded fleet, API, Vite, browser).
# Delegates to scripts/start-qtelescope-demo.sh on Linux, macOS, Git Bash, or WSL.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DemoSh = Join-Path $Root "scripts" "start-qtelescope-demo.sh"

function Test-UnixLike {
  if ($PSVersionTable.PSEdition -eq 'Core' -and ($IsLinux -or $IsMacOS)) { return $true }
  if (Test-Path "/etc/os-release") { return $true }
  return $false
}

function Invoke-DemoBash([string]$BashExe, [string]$RepoPath) {
  if (-not (Test-Path $DemoSh)) { throw "Missing $DemoSh" }
  Write-Host "Starting Q-TeleScope demo via bash…" -ForegroundColor Cyan
  & $BashExe -lc "cd $(($RepoPath -replace "'", "'\\''")) && bash scripts/start-qtelescope-demo.sh"
  $code = $LASTEXITCODE
  if ($code -ne 0) {
    Write-Host "Demo launcher exited with code $code" -ForegroundColor Red
    if ($Host.Name -eq 'ConsoleHost') { Read-Host "Press Enter to close" }
  }
  exit $code
}

# Linux / macOS PowerShell
if (Test-UnixLike) {
  $bashCmd = Get-Command bash -ErrorAction SilentlyContinue
  if (-not $bashCmd) { throw "bash not found" }
  Invoke-DemoBash $bashCmd.Source $Root
}

# Git Bash / MSYS on Windows
$gitBash = @(
  "${env:ProgramFiles}\Git\bin\bash.exe",
  "${env:ProgramFiles(x86)}\Git\bin\bash.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($gitBash) {
  $winPath = $Root -replace '\\', '/'
  if ($winPath -match '^[A-Za-z]:') {
    $drive = $winPath.Substring(0, 1).ToLower()
    $winPath = "/$drive" + $winPath.Substring(2)
  }
  Invoke-DemoBash $gitBash $winPath
}

# WSL (repo on Windows drive or inside Linux home)
$wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
if ($wsl) {
  $wslRoot = & wsl.exe wslpath -a $Root 2>$null
  if ($LASTEXITCODE -eq 0 -and $wslRoot) {
    Write-Host "Starting Q-TeleScope demo via WSL…" -ForegroundColor Cyan
    & wsl.exe -e bash -lc "cd $(($wslRoot -replace "'", "'\\''")) && bash scripts/start-qtelescope-demo.sh"
    $code = $LASTEXITCODE
    if ($code -ne 0 -and $Host.Name -eq 'ConsoleHost') { Read-Host "Press Enter to close" }
    exit $code
  }
}

Write-Host @"

Q-TeleScope demo needs bash + local-lab-restart.sh (Linux or WSL).

Options:
  1. WSL: clone repo in Linux, double-click this .ps1 again
  2. Git for Windows: install Git Bash, re-run
  3. Linux: run  bash scripts/start-qtelescope-demo.sh

"@ -ForegroundColor Yellow

Read-Host "Press Enter to close"
exit 1