# Local dev PostgreSQL cluster bootstrap for SocietyMitra
# Runs an isolated PostgreSQL instance inside .pgdata/ on 127.0.0.1:5433
# without touching any system-wide PostgreSQL service.

$ErrorActionPreference = "Stop"
$PgBin = "C:\Program Files\PostgreSQL\19\bin"
$RootDir = Split-Path $PSScriptRoot -Parent
$DataDir = Join-Path $RootDir ".pgdata"
$LogFile = Join-Path $RootDir ".pgdata\postgres.log"
$PwFile = Join-Path $RootDir ".pgdata.pw"
$DbPass = "societymitra_dev"
$Port = 5433

if (-not (Test-Path (Join-Path $DataDir "PG_VERSION"))) {
  Write-Host "Initializing isolated PostgreSQL cluster at $DataDir ..."
  Set-Content -Path $PwFile -Value $DbPass -NoNewline -Encoding ASCII
  try {
    & "$PgBin\initdb.exe" -D $DataDir -U postgres --encoding=UTF8 --locale=C --pwfile=$PwFile --auth=scram-sha-256
    if ($LASTEXITCODE -ne 0) { throw "initdb failed" }
  } finally {
    if (Test-Path $PwFile) { Remove-Item $PwFile -Force }
  }
  Add-Content -Path (Join-Path $DataDir "postgresql.conf") -Value "`nport = $Port`nlisten_addresses = '127.0.0.1'`n"
}

& "$PgBin\pg_isready.exe" -h 127.0.0.1 -p $Port | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Starting local PostgreSQL on 127.0.0.1:$Port ..."
  & "$PgBin\pg_ctl.exe" -D $DataDir -l $LogFile -w start
  if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed" }
}

$env:PGPASSWORD = $DbPass
$exists = & "$PgBin\psql.exe" -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='societymitra';"
if ($exists -ne "1") {
  Write-Host "Creating database 'societymitra' ..."
  & "$PgBin\createdb.exe" -h 127.0.0.1 -p $Port -U postgres societymitra
  if ($LASTEXITCODE -ne 0) { throw "createdb failed" }
}

Write-Host "Local PostgreSQL ready at postgresql://postgres:$DbPass@127.0.0.1:$Port/societymitra"
