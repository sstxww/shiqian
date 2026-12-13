param(
    [string] $SdkRoot = (Join-Path $PSScriptRoot '.local/sdk'),
    [string] $JavaRoot = $env:JAVA_HOME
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
$keyDir = Join-Path $PSScriptRoot '.local/signing'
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
$manifest = "$main/AndroidManifest.xml"
$version = ([xml](Get-Content -LiteralPath $manifest -Raw -Encoding UTF8)).manifest.versionName
New-Item -ItemType Directory -Path "$work/classes", "$work/dex", $out, $keyDir -Force | Out-Null
foreach ($asset in @('index.html', 'dashboard.js', 'studio.js', 'style.css', 'checkin.js', 'direct.js', 'balance.js', 'art.js')) {
    if (-not (Test-Path -LiteralPath "$main/assets/$asset")) { throw "Missing asset: $asset" }
}
# The Windows AAPT2 executable expects relative paths when the project folder contains Chinese characters.
Push-Location -LiteralPath $PSScriptRoot
try {
    $relativeFramework = Resolve-Path -Relative -LiteralPath $framework
    Invoke-BuildTool "$tools/aapt2.exe" @('compile', '--dir', 'app\src\main\res', '-o', "$relativeWork\res.zip")
    Invoke-BuildTool "$tools/aapt2.exe" @('link', '-o', "$relativeWork\raw.apk", '--manifest',
        'app\src\main\AndroidManifest.xml', '-I', $relativeFramework, '-A', 'app\src\main\assets', "$relativeWork\res.zip")
} finally { Pop-Location }
Invoke-BuildTool "$JavaRoot/bin/javac.exe" (@('-encoding', 'UTF-8', '-source', '8', '-target', '8',
    '-Xlint:-options', '-bootclasspath', "$tools/core-lambda-stubs.jar;$framework",
    '-d', "$work/classes") + $sourceFiles)
Invoke-BuildTool "$JavaRoot/bin/jar.exe" @('cf', "$work/classes.jar", '-C', "$work/classes", '.')
Invoke-BuildTool $java @('-cp', "$tools/lib/d8.jar", 'com.android.tools.r8.D8',
    '--release', '--lib', $framework, '--min-api', '24', '--output', "$work/dex", "$work/classes.jar")

Add-Type -AssemblyName System.IO.Compression.FileSystem
$apk = [IO.Compression.ZipFile]::Open("$work/raw.apk", [IO.Compression.ZipArchiveMode]::Update)
try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, "$work/dex/classes.dex", 'classes.dex') | Out-Null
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
$target = Join-Path $out "Shiqian-$version.apk"
Copy-Item -LiteralPath "$work/signed.apk" -Destination $target -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $target | Format-List
