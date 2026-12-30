param([int]$ProcessId, [int]$Port, [string]$Entry, [string]$ExpectedStart, [switch]$Stop)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot)
$postgres = Join-Path $root '.crm-local\pgsql\bin\postgres.exe'
$radar = Join-Path $root 'experiments\radar-mvp\radar.py'
$nodeEntries = @((Join-Path $root 'backend\dist\main.js'),(Join-Path $root 'frontend\node_modules\next\dist\bin\next'))
$p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
if (!$p) { exit 2 }
$info = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
$stamp = $p.StartTime.ToUniversalTime().Ticks.ToString()
if ($Entry -eq $postgres) {
    if ($Stop -or $info.ExecutablePath -ne $postgres -or $Port -ne 45432) { exit 3 }
} elseif ($Entry -eq $radar) {
    if ($info.ExecutablePath -ne (Get-Command python.exe).Source -or
        !$info.CommandLine.Contains($Entry) -or ($ExpectedStart -and $stamp -ne $ExpectedStart) -or
        ($Port -and $Port -ne 45438)) { exit 3 }
} elseif ($Entry -notin $nodeEntries -or $info.ExecutablePath -ne (Get-Command node.exe).Source -or
    !$info.CommandLine.Contains($Entry) -or ($ExpectedStart -and $stamp -ne $ExpectedStart)) {
    exit 3
}
if ($Stop) {
    if (!$ExpectedStart) { exit 3 }
    $p.Kill()
    if (!$p.WaitForExit(10000)) { exit 4 }
} elseif ($Port) {
    $listener = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    if ($listener.Count -ne 1 -or $listener[0].LocalAddress -ne '127.0.0.1' -or
        $listener[0].OwningProcess -ne $ProcessId) { exit 5 }
}
$stamp
