#Requires -Version 7.0
[CmdletBinding()]
param(
    [string] $SdkRoot = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { "$env:LOCALAPPDATA\Android\Sdk" }),
    [string] $BuildTools,
    [string] $PlatformJar,
    [switch] $InitializeSigningKey
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows) { throw 'This script uses the Windows user credential store.' }
if (!$BuildTools) { $BuildTools = Join-Path $SdkRoot 'build-tools/36.0.0' }
if (!$PlatformJar) { $PlatformJar = Join-Path $SdkRoot 'platforms/android-36/android.jar' }
$jdk = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin' } else { Split-Path (Get-Command javac.exe).Source }
$java = Join-Path $jdk 'java.exe'
$aapt = Join-Path $BuildTools 'aapt2.exe'
$align = Join-Path $BuildTools 'zipalign.exe'
$signer = Join-Path $BuildTools 'lib/apksigner.jar'
$d8 = Join-Path $BuildTools 'lib/d8.jar'
foreach ($required in $java,$aapt,$align,$signer,$d8,$PlatformJar) {
    if (!(Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing build tool: $required" }
}
$main = Join-Path $PSScriptRoot 'src/main'
$source = (Resolve-Path "$PSScriptRoot/../scofen-web/src/main/resources/static").Path
$manifest = Join-Path $main 'AndroidManifest.xml'
$version = ([xml](Get-Content -LiteralPath $manifest -Raw)).manifest.versionName
$out = Join-Path $PSScriptRoot 'target'
$work = Join-Path $out ([Guid]::NewGuid().ToString('N'))
$assets = "$work/assets/web"
$apk = "$out/ScofenModelerStudio-$version.apk"
New-Item -ItemType Directory -Path $assets,"$work/classes","$work/dex" | Out-Null

# Use the same hashed UI, workers, icons and licenses as the subpath web release.
Copy-Item -Path "$source/*" -Destination $assets -Recurse
Copy-Item -Path "$main/web/*" -Destination "$assets/assets"
$index = Get-Content -Raw -LiteralPath "$source/index.html"
if (!$index.Contains('/scofen/modelerStudio/assets/index-') -or !$index.Contains('</head>')) {
    throw 'Build the frontend with npm run build:subpath first.'
}
$mobile = '<link rel="stylesheet" href="./assets/android.css"><script defer src="./assets/android.js"></script>'
Set-Content -LiteralPath "$assets/index.html" -Value ($index.Replace('</head>',"$mobile</head>")) -Encoding utf8NoBOM
& $aapt compile --dir "$main/res" -o "$work/res.zip"
& $aapt link -o "$work/unsigned.apk" -I $PlatformJar --manifest $manifest "$work/res.zip"
$files = (Get-ChildItem -Path "$main/java" -Recurse -Filter '*.java').FullName
& "$jdk/javac.exe" -encoding UTF-8 --release 8 -classpath $PlatformJar -d "$work/classes" $files
& "$jdk/jar.exe" cf "$work/app.jar" -C "$work/classes" .
& $java -cp $d8 com.android.tools.r8.D8 --release --lib $PlatformJar --min-api 26 --output "$work/dex" "$work/app.jar"
# aapt2 -A on Windows can put backslashes in nested entries. AssetManager
# requires exact forward-slash names, even if a desktop unzip tool accepts both.
& "$jdk/jar.exe" uf "$work/unsigned.apk" -C "$work/dex" classes.dex -C $work assets
& $align -f -p 4 "$work/unsigned.apk" "$work/aligned.apk"

# A new key must be explicitly requested and can never overwrite an existing signing identity.
$signing = Join-Path $env:LOCALAPPDATA 'ScofenModelerStudio/Signing'
$keystore = Join-Path $signing 'modeler-release.p12'
$protected = Join-Path $signing 'modeler-release.dpapi'
$alias = 'scofen-modeler'
if (Test-Path Env:SCOFEN_APK_KEY_PASS) { throw 'SCOFEN_APK_KEY_PASS must be unset.' }
try {
    if (!(Test-Path -LiteralPath $keystore) -and !(Test-Path -LiteralPath $protected) -and $InitializeSigningKey) {
        New-Item -ItemType Directory -Force -Path $signing | Out-Null
        $env:SCOFEN_APK_KEY_PASS = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(36))
        ConvertTo-SecureString $env:SCOFEN_APK_KEY_PASS -AsPlainText -Force | ConvertFrom-SecureString |
            Set-Content -LiteralPath $protected -NoNewline
        & "$jdk/keytool.exe" -genkeypair -noprompt -alias $alias -keyalg RSA -keysize 3072 -validity 10950 -storetype PKCS12 -keystore $keystore -storepass:env SCOFEN_APK_KEY_PASS -dname 'CN=Scofen Modeler Studio, O=Scofen'
    } elseif ((Test-Path -LiteralPath $keystore) -and (Test-Path -LiteralPath $protected)) {
        $secret = Get-Content -LiteralPath $protected -Raw | ConvertTo-SecureString
        $env:SCOFEN_APK_KEY_PASS = [Net.NetworkCredential]::new('', $secret).Password
    } else {
        throw 'Restore the Modeler signing key. For a first build only, specify -InitializeSigningKey.'
    }
    & $java -jar $signer sign --ks $keystore --ks-key-alias $alias --ks-pass env:SCOFEN_APK_KEY_PASS --v4-signing-enabled false --out "$work/release.apk" "$work/aligned.apk"
} finally {
    Remove-Item Env:SCOFEN_APK_KEY_PASS -ErrorAction SilentlyContinue
}
& $java -jar $signer verify --verbose --print-certs "$work/release.apk"
& $align -c -p 4 "$work/release.apk"
$zip = [IO.Compression.ZipFile]::OpenRead("$work/release.apk")
try {
    if ($zip.Entries.FullName -match '\\|\.(jks|p12|keystore|env|dpapi|pem|key)$') {
        throw 'Invalid APK entry path or unexpected signing material.'
    }
    $resources = Get-ChildItem -LiteralPath $assets -File -Recurse
    foreach ($file in $resources) {
        $name = [IO.Path]::GetRelativePath($work, $file.FullName).Replace('\','/')
        $entry = $zip.GetEntry($name)
        if (!$entry) { throw "Missing APK resource: $name" }
        $stream = $entry.Open()
        try { $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)) }
        finally { $stream.Dispose() }
        if ($hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) { throw "Corrupt APK resource: $name" }
    }
    Write-Host "Verified $($resources.Count) embedded UI files."
} finally { $zip.Dispose() }
$badging = & $aapt dump badging "$work/release.apk"
if (!($badging -match "^launchable-activity: name='com.scofen.modeler.MainActivity'") -or ($badging -match 'application-debuggable')) {
    throw 'Invalid launcher or debuggable package.'
}
$badging | Select-String '^(package:|minSdkVersion:|targetSdkVersion:|launchable-activity:|uses-permission:)'
Copy-Item -LiteralPath "$work/release.apk" -Destination $apk -Force
Get-FileHash -LiteralPath $apk -Algorithm SHA256 | Format-List
