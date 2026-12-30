param(
    [string] $SdkRoot = (Join-Path $PSScriptRoot '.local/sdk'),
    [string] $JavaRoot = $env:JAVA_HOME,
    [string] $SigningRoot = (Join-Path $PSScriptRoot '.local/signing'),
    [string] $DependencyRoot = (Join-Path $PSScriptRoot '.local/dependencies'),
    [switch] $SideBySide
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $JavaRoot) { $JavaRoot = 'C:\Program Files\Java\jdk-21' }
if (!$PSBoundParameters.ContainsKey('SdkRoot') -and !(Test-Path -LiteralPath $SdkRoot)) {
    $SdkRoot = Join-Path $env:LOCALAPPDATA 'Android/Sdk'
}
$tools = Join-Path $SdkRoot 'build-tools/36.0.0'
$framework = Join-Path $SdkRoot 'platforms/android-36/android.jar'
$java = Join-Path $JavaRoot 'bin/java.exe'
$signer = Join-Path $tools 'lib/apksigner.jar'
$main = Join-Path $PSScriptRoot 'app/src/main'
$keyDir = $SigningRoot
if ($PSBoundParameters.ContainsKey('SigningRoot') -and
    (!(Test-Path "$keyDir/shiqian.p12") -or !(Test-Path "$keyDir/key.pass"))) {
    throw 'Expected existing signing files in SigningRoot'
}
$relativeWork = '.local\build\' + [guid]::NewGuid().ToString('N')
$work = Join-Path $PSScriptRoot $relativeWork
$out = Join-Path $PSScriptRoot 'dist'

function Invoke-BuildTool([string] $Program, [string[]] $Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE" }
}
foreach ($item in @($framework, $java, $signer, "$tools/aapt2.exe", "$tools/lib/d8.jar", "$tools/zipalign.exe")) {
    if (-not (Test-Path -LiteralPath $item)) { throw "Missing build dependency: $item" }
}
$sourceFiles = @(Get-ChildItem -Path "$main/java" -Recurse -Filter *.java | ForEach-Object FullName)
$manifestPath = 'app\src\main\AndroidManifest.xml'
[xml] $manifest = Get-Content -LiteralPath "$main/AndroidManifest.xml" -Raw -Encoding UTF8
$version = $manifest.manifest.versionName
$prefix = 'Shiqian'
New-Item -ItemType Directory -Path "$work/classes", "$work/dex", $out, $keyDir -Force | Out-Null
if ($SideBySide) {
    # The parallel app keeps the Java namespace and the original signing identity.
    $ns = 'http://schemas.android.com/apk/res/android'
    $package = $manifest.manifest.package
    $application = $manifest.manifest.application
    if ($package -ne 'cn.shijian.shiqian' -or $application.activity.GetAttribute('name', $ns) -ne '.MainActivity') {
        throw 'Unexpected source manifest for side-by-side build'
    }
    $manifest.manifest.package = "$package.any"
    $application.activity.SetAttribute('name', $ns, "$package.MainActivity") | Out-Null
    $application.SetAttribute('label', $ns, ($application.GetAttribute('label', $ns) + [char]0xB7 + 'Any')) | Out-Null
    $manifestPath = "$relativeWork\AndroidManifest.xml"
    $manifest.Save((Join-Path $PSScriptRoot $manifestPath))
    $prefix = 'Shiqian-Any'
}
# AndroidX WebKit supplies the supported multi-profile API for account windows.
# Pin the exact Google Maven artifact for both offline checks and release builds.
function Resolve-AndroidLibrary([string] $Artifact, [string] $Sha256) {
    $name = [IO.Path]::GetFileName($Artifact)
    $path = Join-Path $DependencyRoot $name
    if (!(Test-Path -LiteralPath $path)) {
        New-Item -ItemType Directory -Path $DependencyRoot -Force | Out-Null
        Invoke-WebRequest -UseBasicParsing -Uri "https://dl.google.com/dl/android/maven2/androidx/$Artifact" -OutFile "$work/$name"
        if ((Get-FileHash -LiteralPath "$work/$name").Hash -ne $Sha256) { throw "Unexpected AndroidX artifact: $name" }
        Copy-Item -LiteralPath "$work/$name" -Destination $path
    }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $Sha256) { throw "AndroidX checksum mismatch: $name" }
    return (Resolve-Path -LiteralPath $path).Path
}
$WebKitAar = Resolve-AndroidLibrary 'webkit/webkit/1.12.1/webkit-1.12.1.aar' '18a0a51ad129e0c8563f031d46c8a7e61169f56ae84e562a0d75686941262111'
# Compile-only annotations, without Kotlin runtime dependencies.
$annotations = Resolve-AndroidLibrary 'annotation/annotation/1.3.0/annotation-1.3.0.jar' '97dc45afefe3a1e421da42b8b6e9f90491477c45fc6178203e3a5e8a05ee8553'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$webkit = [IO.Compression.ZipFile]::OpenRead($WebKitAar)
try {
    [IO.Compression.ZipFileExtensions]::ExtractToFile($webkit.GetEntry('classes.jar'), "$work/webkit.jar")
    [IO.Compression.ZipFileExtensions]::ExtractToFile($webkit.GetEntry('META-INF/androidx/webkit/webkit/LICENSE.txt'), "$work/webkit-license.txt")
} finally { $webkit.Dispose() }
# Git checkouts may use CRLF on Windows. Package the same UTF-8 web assets as an LF checkout.
Copy-Item -LiteralPath "$main/assets" -Destination "$work/assets" -Recurse
$utf8 = [Text.UTF8Encoding]::new($false, $true)
foreach ($asset in @('index.html', 'dashboard.js', 'studio.js', 'style.css', 'checkin.js', 'direct.js', 'balance.js', 'art.js')) {
    $path = "$work/assets/$asset"
    if (-not (Test-Path -LiteralPath $path)) { throw "Missing asset: $asset" }
    $text = [IO.File]::ReadAllText($path, $utf8)
    [IO.File]::WriteAllText($path, $text.Replace("`r`n", "`n"), $utf8)
}
# The Windows AAPT2 executable expects relative paths when the project folder contains Chinese characters.
Push-Location -LiteralPath $PSScriptRoot
try {
    $relativeFramework = Resolve-Path -Relative -LiteralPath $framework
    Invoke-BuildTool "$tools/aapt2.exe" @('compile', '--dir', 'app\src\main\res', '-o', "$relativeWork\res.zip")
    Invoke-BuildTool "$tools/aapt2.exe" @('link', '-o', "$relativeWork\raw.apk", '--manifest',
        $manifestPath, '-I', $relativeFramework, '-A', "$relativeWork\assets", "$relativeWork\res.zip")
} finally { Pop-Location }
Invoke-BuildTool "$JavaRoot/bin/javac.exe" (@('-encoding', 'UTF-8', '-source', '8', '-target', '8',
    '-Xlint:-options', '-bootclasspath', "$tools/core-lambda-stubs.jar;$framework",
    '-classpath', "$work/webkit.jar;$annotations", '-d', "$work/classes") + $sourceFiles)
Invoke-BuildTool "$JavaRoot/bin/jar.exe" @('cf', "$work/classes.jar", '-C', "$work/classes", '.')
Invoke-BuildTool $java @('-cp', "$tools/lib/d8.jar", 'com.android.tools.r8.D8',
    '--release', '--lib', $framework, '--min-api', '24', '--output', "$work/dex", "$work/classes.jar", "$work/webkit.jar")

$apk = [IO.Compression.ZipFile]::Open("$work/raw.apk", [IO.Compression.ZipArchiveMode]::Update)
try {
    # Match aapt2's fixed timestamp so a fresh build directory cannot change the signed APK.
    $stamp = $apk.GetEntry('AndroidManifest.xml').LastWriteTime
    $dexEntry = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, "$work/dex/classes.dex", 'classes.dex')
    $dexEntry.LastWriteTime = $stamp
    $licenseEntry = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, "$work/webkit-license.txt", 'META-INF/androidx/webkit/webkit/LICENSE.txt')
    $licenseEntry.LastWriteTime = $stamp
} finally { $apk.Dispose() }
Push-Location -LiteralPath $PSScriptRoot
try {
    Invoke-BuildTool "$tools/zipalign.exe" @('-f', '4', "$relativeWork\raw.apk", "$relativeWork\aligned.apk")
} finally { Pop-Location }

# Keep the signing identity local and stable across upgrades. Only the APK goes into dist.
$keystore = "$keyDir/shiqian.p12"
$password = "$keyDir/key.pass"
if (-not (Test-Path -LiteralPath $keystore)) {
    $random = New-Object byte[] 36
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($random) } finally { $rng.Dispose() }
    [IO.File]::WriteAllText($password, [Convert]::ToBase64String($random), [Text.Encoding]::ASCII)
    Invoke-BuildTool "$JavaRoot/bin/keytool.exe" @('-genkeypair', '-keystore', $keystore,
        '-storetype', 'PKCS12', '-storepass:file', $password, '-keypass:file', $password,
        '-alias', 'shiqian', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000',
        '-dname', 'CN=Shiqian Personal')
}
Invoke-BuildTool $java @('-jar', $signer, 'sign', '--ks', $keystore, '--ks-pass', "file:$password",
    '--v4-signing-enabled', 'false', '--out', "$work/signed.apk", "$work/aligned.apk")
Invoke-BuildTool $java @('-jar', $signer, 'verify', '--verbose', '--print-certs', "$work/signed.apk")
Push-Location -LiteralPath $PSScriptRoot
try {
    Invoke-BuildTool "$tools/zipalign.exe" @('-c', '4', "$relativeWork\signed.apk")
} finally { Pop-Location }
$target = Join-Path $out "$prefix-$version.apk"
Copy-Item -LiteralPath "$work/signed.apk" -Destination $target -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $target | Format-List
