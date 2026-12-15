param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'ScofenModelerStudio/magicdraw-m0-m5-dec15/exchange-samples/reqif-schema'))
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'fixtures/reqif-schema-manifest.json') -Raw | ConvertFrom-Json
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
foreach ($entry in $manifest.files) {
    $target = Join-Path $Destination $entry.name
    if (-not (Test-Path -LiteralPath $target)) {
        $uri = "https://raw.githubusercontent.com/eclipse-rmf/org.eclipse.rmf/$($manifest.revision)/$($manifest.directory)/$($entry.name)"
        Invoke-WebRequest -Uri $uri -OutFile $target
    }
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $entry.sha256) { throw "Schema hash mismatch: $($entry.name)" }
}
Write-Output "Verified $($manifest.files.Count) fixed-revision schema files. Set SCOFEN_REQIF_SCHEMAS=$Destination when running Maven."
