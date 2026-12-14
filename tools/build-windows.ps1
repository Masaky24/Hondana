# SPDX-License-Identifier: MPL-2.0
#requires -Version 5.1
param(
    [Parameter(Mandatory)][string] $Destination,
    [string] $Cache = (Join-Path $PSScriptRoot '..\..\runtime\cliente'),
    [switch] $Download
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (Test-Path -LiteralPath $target) { throw 'La compilacion necesita un destino nuevo.' }
if (-not [Environment]::Is64BitOperatingSystem) { throw 'Se requiere Windows x64.' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw 'Falta el compilador de .NET Framework x64.' }
if (Get-Command git -ErrorAction SilentlyContinue) {
    $revision = & git -C $root rev-parse --short=12 HEAD
    if ($LASTEXITCODE) { throw 'No se encontro la revision de origen.' }
    $changes = & git -C $root status --porcelain
    if ($LASTEXITCODE) { throw 'No se pudo verificar el estado Git.' }
} else {
    # Without Git the build is marked as untraceable instead of failing.
    Write-Warning 'Git no esta instalado: la compilacion queda marcada como sin-git.'
    $revision = 'sin-git'
    $changes = 'desconocido'
}
$product = "0.2.0-dev.1+$revision"
if ($changes) { $product += '.dirty' }

$archives = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'windows-dependencies.json') | ConvertFrom-Json
$cachePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Cache)
[IO.Directory]::CreateDirectory($cachePath) | Out-Null
function Get-VerifiedArchive($pin) {
    $file = Join-Path $cachePath $pin.file
    if (-not (Test-Path -LiteralPath $file)) {
        if (-not $Download) { throw "Falta $file. Usa -Download o prepara la cache fijada." }
        Invoke-WebRequest -UseBasicParsing -Uri $pin.url -OutFile $file
    }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $pin.sha256) {
        throw "SHA-256 incorrecto: $file"
    }
    return $file
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
function Expand-ZipEntries($archive, $folder, [scriptblock] $selectPath) {
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        foreach ($entry in $zip.Entries) {
            if (-not $entry.Name) { continue }
            $relative = & $selectPath $entry.FullName
            if (-not $relative) { continue }
            $file = [IO.Path]::GetFullPath((Join-Path $folder $relative))
            $prefix = [IO.Path]::GetFullPath($folder) + '\'
            if (-not $file.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
                throw "Ruta inesperada en $archive"
            }
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file)) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file, $false)
        }
    } finally { $zip.Dispose() }
}

$suwayomi = Get-VerifiedArchive $archives.suwayomi
$python = Get-VerifiedArchive $archives.python
$pillow = Get-VerifiedArchive $archives.pillow
$webview = Get-VerifiedArchive $archives.webview2
$ecj = Get-VerifiedArchive $archives.ecj

[IO.Directory]::CreateDirectory($target) | Out-Null
$runtime = Join-Path $target 'runtime\suwayomi'
Expand-ZipEntries $suwayomi $runtime {
    param($name)
    if ($name -match '^[^/]+/((?:jre/.*)|(?:bin/Suwayomi-Server\.jar))$') { $Matches[1] }
}
$pythonDir = Join-Path $target 'python'
Expand-ZipEntries $python $pythonDir { param($name) $name }
Expand-ZipEntries $pillow $pythonDir { param($name) $name }
Set-Content -LiteralPath (Join-Path $pythonDir 'python314._pth') -Encoding Ascii -Value @('python314.zip', '.', '..')
Expand-ZipEntries $webview $target {
    param($name)
    if ($name -match '^lib/net462/(Microsoft\.Web\.WebView2\.(?:Core|WinForms)\.dll)$') {
        $Matches[1]
    } elseif ($name -eq 'build/native/x64/WebView2Loader.dll') {
        'WebView2Loader.dll'
    } elseif ($name -eq 'LICENSE.txt') {
        'LICENSE-WebView2.txt'
    }
}

$desktop = Join-Path $target 'desktop'
$classes = Join-Path $desktop 'jvm-classes'
[IO.Directory]::CreateDirectory($classes) | Out-Null
$java = Join-Path $runtime 'jre\bin\java.exe'
& $java -jar $ecj -17 -encoding UTF-8 -proc:none -d $classes (Join-Path $root 'desktop\YomuEngine.java')
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $classes 'YomuEngine.class'))) {
    throw 'Fallo la compilacion del lanzador Java.'
}

$metadata = Join-Path ([IO.Path]::GetDirectoryName($target)) ("version-$([guid]::NewGuid().ToString('N')).cs")
@"
using System.Reflection;
[assembly: AssemblyTitle("Yomu-Mihon")]
[assembly: AssemblyProduct("Yomu-Mihon")]
[assembly: AssemblyVersion("0.0.2.0")]
[assembly: AssemblyFileVersion("0.0.2.0")]
[assembly: AssemblyInformationalVersion("$product")]
"@ | Set-Content -LiteralPath $metadata -Encoding Ascii
# The icon is drawn from tools/make_icon.py at build time, so no binary lives in Git.
$icon = Join-Path ([IO.Path]::GetDirectoryName($target)) ("icon-$([guid]::NewGuid().ToString('N')).ico")
& (Join-Path $pythonDir 'python.exe') -I -X utf8 (Join-Path $root 'tools\make_icon.py') --ico $icon
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $icon)) { throw 'Fallo la generacion del icono.' }
$compileArgs = @(
    '/nologo','/target:winexe','/platform:x64','/codepage:65001',"/out:$target\YomuMihon.exe","/win32icon:$icon",
    '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
    "/reference:$target\Microsoft.Web.WebView2.Core.dll","/reference:$target\Microsoft.Web.WebView2.WinForms.dll",
    (Join-Path $root 'desktop\ReaderWindow.cs'),(Join-Path $root 'desktop\FolderPicker.cs'),$metadata
)
& $csc @compileArgs
if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion del cliente WinForms.' }
Remove-Item -LiteralPath $icon, $metadata -ErrorAction SilentlyContinue

foreach ($item in @('backup.py','engine.py','export_book.py','import_book.py','server.py','demo','ui')) {
    Copy-Item -LiteralPath (Join-Path $root "desktop\$item") -Destination $desktop -Recurse
}
[IO.Directory]::CreateDirectory((Join-Path $target 'tools')) | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'tools\verify_suwayomi.py') -Destination (Join-Path $target 'tools')
foreach ($item in @('LICENSE','THIRD_PARTY_NOTICES.md','docs\CLIENTE_PROVISIONAL.md','docs\PRUEBA_SUWAYOMI.md','docs\COMPILACION.md')) {
    $relative = if ($item -eq 'docs\CLIENTE_PROVISIONAL.md') { 'CLIENTE_PROVISIONAL.md' } else { $item }
    $path = Join-Path $target $relative
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
    Copy-Item -LiteralPath (Join-Path $root $item) -Destination $path
}
$license = Join-Path $pythonDir "pillow-$($archives.pillow.version).dist-info\licenses\LICENSE"
if (-not (Test-Path -LiteralPath $license)) { throw 'No se encontro el aviso de licencia de Pillow.' }
$information = [ordered]@{
    version = $product
    sourceRevision = $revision
    workingTreeModified = [bool]$changes
    platform = 'Windows 10 x64'
    compiler = (Get-Item -LiteralPath $csc).VersionInfo.FileVersion
    dependencies = $archives
}
$information | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $target 'build-info.json') -Encoding UTF8
Write-Output "$product $target"
