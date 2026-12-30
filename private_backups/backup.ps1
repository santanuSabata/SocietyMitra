# SocietyMitra — PostgreSQL Backup Script (PowerShell)
param(
  [string]$DatabaseUrl = $env:DATABASE_URL
)

if (-not $DatabaseUrl) {
  $DatabaseUrl = "postgresql://postgres:postgres@localhost:5432/societymitra"
}

$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$OutFile = Join-Path $PSScriptRoot "societymitra-$Timestamp.dump"

Write-Host "Creating PostgreSQL custom-format dump at $OutFile ..."
pg_dump --format=custom --no-owner --no-privileges $DatabaseUrl -f $OutFile

if ($LASTEXITCODE -eq 0) {
  Write-Host "Backup complete: $OutFile"
} else {
  Write-Error "pg_dump failed with exit code $LASTEXITCODE"
}
