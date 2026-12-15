param(
  [string]$Maven = (Join-Path $PSScriptRoot '../../mvnw.cmd'),
  [string]$Output = (Join-Path $env:LOCALAPPDATA 'ScofenModelerStudio/magicdraw-m0-m5-dec15'),
  [switch]$Benchmark,
  [switch]$BenchmarkOnly
)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
New-Item -ItemType Directory -Path $Output -Force | Out-Null
$taskName = 'scofen-engineering-qa-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start(); $dbPort = $listener.LocalEndpoint.Port; $listener.Stop()
$secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$ownedContainer = $null
$saved = @{}
$keys = @('MYSQL_ROOT_PASSWORD','MYSQL_DATABASE','SCOFEN_TEST_MYSQL_URL','SCOFEN_TEST_MYSQL_USERNAME','SCOFEN_TEST_MYSQL_PASSWORD','SCOFEN_USE_TEST_MYSQL','SCOFEN_SHOTS')
foreach ($key in $keys) { $saved[$key] = [Environment]::GetEnvironmentVariable($key) }
Push-Location $repo
try {
  $env:MYSQL_ROOT_PASSWORD = $secret; $env:MYSQL_DATABASE = 'scofen'
  $containerOutput = & docker run --detach --rm --name $taskName --label 'scofen.engineering.acceptance=true' --publish "127.0.0.1:${dbPort}:3306" --env MYSQL_ROOT_PASSWORD --env MYSQL_DATABASE mysql:8.4 --max-allowed-packet=67108864
  $ownedContainer = ($containerOutput -join '').Trim()
  if ($LASTEXITCODE -ne 0 -or $ownedContainer -notmatch '^[a-f0-9]{64}$') { throw 'Cannot start the isolated MySQL acceptance container.' }
  $ready = $false
  for ($attempt = 0; $attempt -lt 120; $attempt++) {
    & docker exec $ownedContainer sh -c 'mysqladmin --protocol=tcp --host=127.0.0.1 --user=root --password="$MYSQL_ROOT_PASSWORD" ping --silent 2>/dev/null' 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw 'MySQL initialization timed out.' }
  $env:SCOFEN_TEST_MYSQL_URL = "jdbc:mysql://127.0.0.1:${dbPort}/scofen?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
  $env:SCOFEN_TEST_MYSQL_USERNAME = 'root'; $env:SCOFEN_TEST_MYSQL_PASSWORD = $secret
  $env:SCOFEN_SHOTS = $Output
  if (-not $BenchmarkOnly) {
    & $Maven -B -ntp -pl scofen-web -am test '-Dtest=MysqlPersistenceExternalTest,EngineeringPersistenceExternalTest' '-Dsurefire.failIfNoSpecifiedTests=false' *> (Join-Path $Output 'database-tests.log')
    if ($LASTEXITCODE -ne 0) { Get-Content (Join-Path $Output 'database-tests.log') -Tail 35; throw 'Real database acceptance tests failed.' }
    Write-Output 'PASS: real MySQL snapshot, history, receipt, atomic rollback and credential persistence tests.'
    & node tools/verify/engineering-restart-e2e.cjs *> (Join-Path $Output 'database-restart.log')
    if ($LASTEXITCODE -ne 0) { Get-Content (Join-Path $Output 'database-restart.log') -Tail 30; throw 'Application restart acceptance failed.' }
    Get-Content (Join-Path $Output 'database-restart.log') -Tail 10
  }
  if ($Benchmark -or $BenchmarkOnly) {
    $env:SCOFEN_USE_TEST_MYSQL = '1'
    & node tools/verify/run-engineering-suite.cjs tools/verify/engineering-scale-benchmark.mjs *> (Join-Path $Output 'database-scale.log')
    if ($LASTEXITCODE -ne 0) { Get-Content (Join-Path $Output 'database-scale.log') -Tail 25; throw 'Database scale benchmark failed.' }
    Get-Content (Join-Path $Output 'database-scale.log') -Tail 12
  }
} finally {
  # Only the container ID returned by this invocation can be removed. No shared volumes are used.
  if ($ownedContainer -match '^[a-f0-9]{64}$') { & docker rm --force $ownedContainer 2>$null | Out-Null }
  foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) }
  Pop-Location
}
