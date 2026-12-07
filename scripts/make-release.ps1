# Builds a clean delivery archive (no secrets, data or installed dependencies).
#   powershell -File scripts/make-release.ps1 -Out D:\sawa_release
param([string]$Out = (Join-Path (Get-Location) "release"))

$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$name = "sawa-united-erp-$version-$stamp"
$stage = Join-Path $Out $name
New-Item -ItemType Directory -Force $stage | Out-Null

$skipDirs = @("node_modules", ".next", ".nm-trash", "data", ".git", "coverage", "release", "dist")
$skipFiles = @(".env", "*.log", "lint.json", "tsconfig.tsbuildinfo")
robocopy $root $stage /E /XD $skipDirs /XF $skipFiles /NFL /NDL /NJH /NJS | Out-Null
# robocopy exit codes below 8 mean success
if ($LASTEXITCODE -ge 8) { throw "copy failed ($LASTEXITCODE)" }

# guard: no secrets in the package
$leak = Get-ChildItem $stage -Recurse -Force -File | Where-Object { $_.Name -match '^\.env($|\.(?!example))' }
if ($leak) { throw ("secret files in package: " + ($leak.FullName -join ', ')) }

$zip = Join-Path $Out "$name.zip"
# .NET directly: entries use "/" separators so the archive unpacks correctly on Linux (Compress-Archive in PS 5.1 writes "\")
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path $zip) { Remove-Item $zip -Force }
$archive = [System.IO.Compression.ZipFile]::Open($zip, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  Get-ChildItem $stage -Recurse -Force -File | ForEach-Object {
    $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal)
  }
} finally { $archive.Dispose() }
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash
"$hash  $name.zip" | Set-Content (Join-Path $Out "$name.zip.sha256") -Encoding ascii
Write-Output "Archive: $zip"
Write-Output "SHA256: $hash"
