# Packages every folder in extensions\ and regenerates registry.json.
param([string]$Repo = 'Murugan-Sekar/HiRes-Extensions', [string]$Branch = 'main')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$dist = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$today = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')

$entries = foreach ($dir in Get-ChildItem (Join-Path $PSScriptRoot 'extensions') -Directory) {
    $m = Get-Content (Join-Path $dir.FullName 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $fileName = "$($m.name).spotiflac-ext"
    $package = Join-Path $dist $fileName
    if (Test-Path $package) { Remove-Item $package }

    $zip = [IO.Compression.ZipFile]::Open($package, 'Create')
    try {
        foreach ($f in Get-ChildItem $dir.FullName -File) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $f.Name)
        }
    } finally { $zip.Dispose() }
    Write-Host "Built $fileName $($m.version)"

    [ordered]@{
        id              = $m.name
        name            = $m.name
        display_name    = $m.displayName
        version         = $m.version
        author          = $m.author
        description     = $m.description
        download_url    = "https://raw.githubusercontent.com/$Repo/$Branch/dist/$fileName"
        category        = 'download'
        tags            = @('flac', 'hi-res', 'live')
        downloads       = 0
        updated_at      = $today
        min_app_version = $m.minAppVersion
    }
}

$registry = [ordered]@{ version = 1; updated_at = $today; extensions = @($entries) }
# Written without a BOM because the app's JSON parser rejects one.
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'registry.json'), ($registry | ConvertTo-Json -Depth 6))
