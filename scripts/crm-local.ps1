param(
    [ValidateSet('start','status','stop','reset','verify','recovery','qa')]
    [string]$Action = 'start'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$local = Join-Path $root '.crm-local'
$log = Join-Path $local 'setup.log'
$lock = $null
Push-Location $root
try {
    if (-not [Environment]::Is64BitOperatingSystem) {
        throw 'El CRM local requiere Windows x64.'
    }
    if (!(Get-Command node.exe -ErrorAction SilentlyContinue)) {
        throw 'Instala Node.js 24 LTS con npm desde https://nodejs.org/.'
    }
    if ($Action -eq 'start') {
        foreach ($tool in 'npm.cmd','curl.exe','tar.exe','python.exe') {
            if (!(Get-Command $tool -ErrorAction SilentlyContinue)) {
                throw "Falta $tool en PATH. Revisa README.md y vuelve a abrir la consola."
            }
        }
        & node.exe -e "process.exit(process.arch === 'x64' && Number(process.versions.node.split('.')[0]) === 24 ? 0 : 1)"
        if ($LASTEXITCODE) { throw 'Usa Node.js 24 LTS para Windows x64.' }
        & python.exe -I -c 'import sys, sqlite3, ssl; sys.exit(sys.version_info < (3, 11))'
        if ($LASTEXITCODE) { throw 'Instala Python 3.12 desde https://www.python.org/downloads/windows/ con Add python.exe to PATH.' }
        if (Test-Path '.git') {
            if (!(Get-Command git.exe -ErrorAction SilentlyContinue) -or
                (git branch --show-current) -notin 'main','dev','feature/radar-comercial') {
                throw 'En un clon usa Git y la rama main, dev o feature/radar-comercial.'
            }
        }
    }
    if (!(Test-Path $local)) {
        New-Item $local -ItemType Directory | Out-Null
    }
    if ((Get-Item -Force $local).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Se requiere una carpeta local independiente.'
    }
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $local /inheritance:r /grant:r "*${sid}:(OI)(CI)F" | Out-Null
    if ($LASTEXITCODE) { throw 'No se pudo proteger la carpeta privada.' }
    try {
        $lock = [IO.File]::Open("$local\operation.lock",'OpenOrCreate','ReadWrite','None')
    } catch { throw 'Ya hay otra operacion en curso o falta acceso a .crm-local.' }

    if ($env:NODE_OPTIONS) { throw 'Usa una consola sin NODE_OPTIONS.' }
    if ($Action -ne 'stop') {
        if ($env:DATABASE_URL -or $env:DIRECT_URL -or $env:BACKEND_URL -or $env:FRONTEND_URL -or
            $env:NODE_ENV -eq 'production' -or $env:VERCEL -or
            (Get-ChildItem Env: | Where-Object Name -match '^PG[A-Z]')) {
            throw 'Se detectaron variables externas. Usa una consola limpia de desarrollo.'
        }
        if (Get-ChildItem '.', 'frontend','backend','backend/prisma' -Force -Filter '.env*' |
            Where-Object Name -ne '.env.example') {
            throw 'Se detecto un .env externo. Usa un worktree sin configuraciones privadas.'
        }
    }
    if ($Action -eq 'start') {
        if (!(Test-Path "$local\pgsql\bin\pg_ctl.exe")) {
            Write-Host 'PostgreSQL  Preparando copia privada para Windows...'
            $zip = "$local\postgres.zip"
            $sha = 'a8cc32b7b87f849fe02f53a07a08f5f3fea1941bd607d347f1454e0502806a08'
            if (!(Test-Path $zip)) {
                & curl.exe -fsSL --retry 2 -o "$zip.part" 'https://get.enterprisedb.com/postgresql/postgresql-17.12-4-windows-x64-binaries.zip' 2>> $log
                if ($LASTEXITCODE) { throw 'Fallo la descarga de PostgreSQL. Consulta .crm-local/setup.log.' }
                Move-Item "$zip.part" $zip
            }
            if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha) { throw 'ZIP de PostgreSQL no verificado.' }
            & tar.exe -xf $zip -C $local pgsql/bin pgsql/lib pgsql/share pgsql/server_license.txt pgsql/commandlinetools_3rd_party_licenses.txt 2>> $log
            if ($LASTEXITCODE) { throw 'Fallo la extraccion de PostgreSQL.' }
            Remove-Item -LiteralPath $zip
        }
    }
    & node.exe "$PSScriptRoot\local\crm.cjs" $Action
    if ($LASTEXITCODE) { exit 1 }
} catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
    Pop-Location
}
