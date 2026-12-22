# Copy the homelab's backups to this PC: a second copy on another machine.
# Only new files are fetched and nothing is ever deleted here.
#   pwsh -File scripts\pull-backups.ps1 -Server <user@host>            fetch now
#   pwsh -File scripts\pull-backups.ps1 -Server <user@host> -Install   also every day at 12:30 (Windows Task Scheduler)
param(
    # user@host, or a host in ~/.ssh/config. Not written here: this repo is public.
    [Parameter(Mandatory)][string]$Server,
    [string]$To = (Join-Path $PSScriptRoot '..\..\organizy-db-backups\homelab'),
    [switch]$Install
)
$ErrorActionPreference = 'Stop'

if ($Install) {
    # Full path: Task Scheduler doesn't have pwsh on its PATH.
    $pwsh = (Get-Process -Id $PID).Path
    $action = New-ScheduledTaskAction -Execute $pwsh -Argument "-NoProfile -WindowStyle Hidden -File `"$PSCommandPath`" -Server $Server"
    # StartWhenAvailable: if the PC was off at 12:30, it runs once it is on.
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName 'Organizy backups from homelab' -Action $action -Settings $settings `
        -Trigger (New-ScheduledTaskTrigger -Daily -At 12:30) -Force | Out-Null
    Write-Output 'Scheduled every day at 12:30.'
}

$null = New-Item -ItemType Directory -Force $To
$To = (Resolve-Path $To).Path
$ssh = '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20'
$remote = ssh @ssh $Server 'ls -1 ~/organizy/backups 2>/dev/null'
if ($LASTEXITCODE -ne 0) { throw "Can't list the backups on $Server" }
$new = @($remote | Where-Object { $_ -match '^organizy-[\w-]+\.(dump|uploads\.tgz|counts)$' -and -not (Test-Path (Join-Path $To $_)) })
foreach ($name in $new) {
    # Under a temporary name first: a cut connection must not leave half a backup.
    scp @ssh -q "${Server}:organizy/backups/$name" (Join-Path $To "$name.part")
    if ($LASTEXITCODE -ne 0) { throw "Copy failed: $name" }
    Move-Item (Join-Path $To "$name.part") (Join-Path $To $name) -Force
}
Write-Output "$($new.Count) new file(s) in $To"
