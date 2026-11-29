param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
try {
    $entry = $zip.GetEntry('manifest.json')
    if (!$entry -or $entry.Length -gt 2097152) { throw 'Invalid built-in manifest' }
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $manifest = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    if ($manifest.schemaVersion -ne 1 -or $manifest.appVersion -cne $Version -or
        @($manifest.resources).Count -lt 1 -or @($manifest.resources).Count -gt 30) {
        throw 'Built-in manifest version or resource count does not match the installer'
    }
    if (Test-Path -LiteralPath $Destination) { throw 'Built-in destination already exists' }
    $assets = New-Item -ItemType Directory -Path (Join-Path $Destination 'assets') -Force
    $total = 0L
    $copied = @{}
    foreach ($resource in $manifest.resources) {
        $asset = [string]$resource.asset
        if ($asset -cnotmatch '^[a-f0-9]{64}\.(png|jpg|jpeg|bmp|gif|mp4|m4v|d92pkg)$' -or
            $resource.sha256 -cne $asset.Split('.')[0]) { throw 'Invalid asset name or digest' }
        if ($copied.ContainsKey($asset)) { continue }
        $entry = $zip.GetEntry("assets/$asset")
        if (!$entry -or $entry.Length -le 0) { throw "Missing asset $asset" }
        $total += $entry.Length
        if ($total -gt 200MB) { throw 'Built-in assets exceed 200 MiB' }
        $output = Join-Path $assets.FullName $asset
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $output)
        if ((Get-FileHash -LiteralPath $output).Hash.ToLowerInvariant() -cne $resource.sha256) {
            throw "Asset checksum mismatch $asset"
        }
        $copied[$asset] = $true
    }
    $manifest | ConvertTo-Json -Depth 100 | Set-Content -LiteralPath (Join-Path $Destination 'manifest.json') -Encoding utf8
} finally { $zip.Dispose() }
