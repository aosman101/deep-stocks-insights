<#
  Installs what is missing, builds the website and starts it.

    .\start.ps1              start the site at http://127.0.0.1:8000
    .\start.ps1 -Port 9000   use another port

  The first run takes several minutes; later runs start straight away.
  If Windows blocks the script: powershell -ExecutionPolicy Bypass -File .\start.ps1
#>
param([int]$Port = 8000)

$ErrorActionPreference = 'Stop'
$backend  = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$python   = Join-Path $backend '.venv\Scripts\python.exe'

function Assert-Ok([string]$What) {
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE). See the messages above." }
}

function New-Secret([int]$Bytes) {
    $buffer = New-Object byte[] $Bytes
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($buffer)
    $rng.Dispose()
    return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

# 1. Python environment
if (-not (Test-Path $python)) {
    $created = $false
    if (Get-Command py -ErrorAction SilentlyContinue) {
        foreach ($version in '3.13', '3.12') {
            $ErrorActionPreference = 'Continue'
            & py "-$version" -m venv (Join-Path $backend '.venv') 2>$null
            $ErrorActionPreference = 'Stop'
            if ($LASTEXITCODE -eq 0 -and (Test-Path $python)) { $created = $true; break }
        }
    }
    if (-not $created) {
        if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
            throw 'Python 3.12 or 3.13 is needed. Install it from https://www.python.org/downloads/'
        }
        & python -c "import sys; sys.exit(sys.version_info[:2] not in ((3, 12), (3, 13)))"
        Assert-Ok 'Finding Python 3.12 or 3.13'
        & python -m venv (Join-Path $backend '.venv')
        Assert-Ok 'Creating the Python environment'
    }
}

# 2. Python packages, only when requirements.txt has changed
$requirements = Join-Path $backend 'requirements.txt'
$stampFile = Join-Path $backend '.venv\requirements.sha256'
$hash = (Get-FileHash $requirements -Algorithm SHA256).Hash
if (-not (Test-Path $stampFile) -or (Get-Content $stampFile -Raw).Trim() -ne $hash) {
    Write-Host 'Installing Python packages...'
    & $python -m pip install --disable-pip-version-check -r $requirements
    Assert-Ok 'Installing Python packages'
    [IO.File]::WriteAllText($stampFile, $hash)
}

# 3. Settings with random secrets, written once and never overwritten
$envFile = Join-Path $backend '.env'
if (-not (Test-Path $envFile)) {
    $lines = @(
        'ENVIRONMENT=production',
        'DEBUG=false',
        "SECRET_KEY=$(New-Secret 48)",
        'ADMIN_EMAIL=admin@deepstockinsights.com',
        'ADMIN_USERNAME=admin',
        "ADMIN_PASSWORD=$(New-Secret 18)",
        '',
        '# Optional, see .env.example',
        'FRED_API_KEY=',
        'FINNHUB_API_KEY=',
        'TWELVE_DATA_API_KEY=',
        'GOLD_API_KEY='
    )
    [IO.File]::WriteAllLines($envFile, $lines)   # UTF-8 without a byte-order mark
    Write-Host "Created $envFile. Your admin email and password are in it." -ForegroundColor Yellow
}

# 4. Website, rebuilt when its source is newer than the last build
$index = Join-Path $frontend 'dist\index.html'
$sources = Get-ChildItem $frontend -File
foreach ($folder in 'src', 'public') { $sources += Get-ChildItem (Join-Path $frontend $folder) -Recurse -File }
$newest = ($sources | Sort-Object LastWriteTime | Select-Object -Last 1).LastWriteTime
if (-not (Test-Path $index) -or (Get-Item $index).LastWriteTime -lt $newest) {
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Node.js is needed to build the website. Install it from https://nodejs.org/'
    }
    Write-Host 'Building the website...'
    Push-Location $frontend
    try {
        & npm.cmd ci --no-fund --no-audit
        Assert-Ok 'Installing website packages'
        & npm.cmd run build
        Assert-Ok 'Building the website'
    } finally { Pop-Location }
}

# 5. Start. One process only: the background jobs and model caches live inside it.
Write-Host "Starting on http://127.0.0.1:$Port (press Ctrl+C to stop)" -ForegroundColor Green
$env:PYTHONUTF8 = '1'
Push-Location $backend
try { & $python -m uvicorn main:app --host 127.0.0.1 --port $Port --workers 1 } finally { Pop-Location }
