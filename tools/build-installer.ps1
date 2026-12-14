# Builds the Windows installer from a package made by build-windows.ps1.
# Usage: tools\build-installer.ps1 -Package <built package> -Output <folder>
# Needs Inno Setup 6 (winget install JRSoftware.InnoSetup).
param(
    [Parameter(Mandatory = $true)][string]$Package,
    [Parameter(Mandatory = $true)][string]$Output
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$Package = (Resolve-Path -LiteralPath $Package).Path
New-Item -ItemType Directory -Force -Path $Output | Out-Null
$Output = (Resolve-Path -LiteralPath $Output).Path

$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $iscc) { throw 'No se encontró Inno Setup 6 (ISCC.exe).' }

# Version without the build suffix: "0.3.0+abc" -> "0.3.0".
$info = Get-Content -LiteralPath (Join-Path $Package 'build-info.json') -Raw | ConvertFrom-Json
$version = ([string]$info.version -split '\+')[0]
if (-not $version) { $version = ((Get-Item (Join-Path $Package 'Hondana.exe')).VersionInfo.ProductVersion -split '\+')[0] }

$icon = Join-Path ([IO.Path]::GetTempPath()) ("hondana-setup-$([guid]::NewGuid().ToString('N')).ico")
try {
    & (Join-Path $Package 'python\python.exe') -I -X utf8 (Join-Path $root 'tools\make_icon.py') --ico $icon
    if ($LASTEXITCODE -ne 0) { throw 'Falló la generación del icono.' }
    & $iscc /Q "/DAppVersion=$version" "/DSource=$Package" "/DOutput=$Output" "/DIcon=$icon" (Join-Path $root 'tools\installer.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Falló Inno Setup.' }
} finally {
    Remove-Item -LiteralPath $icon -ErrorAction SilentlyContinue
}
Join-Path $Output "Hondana-$version-instalador.exe"
