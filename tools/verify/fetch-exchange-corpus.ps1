param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'ScofenModelerStudio/magicdraw-m0-m5-dec15/exchange-samples'))
$ErrorActionPreference = 'Stop'
$corpusRevision = '7b09a59fc7e900177524f06f8a42dcc3d3c1aced'
$corpusFiles = @{
    'CommodityFlowNetwork.xml' = '0BFE4B59F2C985C8B1C1C84F6C4E73EE9122537519384DE34173AEFEC263DB87'
    'DiscreteEventLogisticsSystems.xml' = 'C6D4F068230681162A3215EF59E010653A7D024BB68B3F77AB5D174A554B525A'
}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
foreach ($corpusFile in $corpusFiles.Keys) {
    $corpusTarget = Join-Path $Destination $corpusFile
    if (-not (Test-Path -LiteralPath $corpusTarget)) {
        Invoke-WebRequest -Uri "https://raw.githubusercontent.com/usnistgov/DiscreteEventLogisticsSystems/$corpusRevision/$corpusFile" -OutFile $corpusTarget
    }
    if ((Get-FileHash -LiteralPath $corpusTarget -Algorithm SHA256).Hash -ne $corpusFiles[$corpusFile]) {
        throw "样本校验失败：$corpusFile。保留文件供检查；请勿用于验收。"
    }
    Write-Output "Verified $corpusFile"
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures/nist/LICENSE.md') -Destination (Join-Path $Destination 'LICENSE.md')
