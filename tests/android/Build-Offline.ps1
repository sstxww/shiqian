# Build a disposable, separate test app without INTERNET permission or the production signing key.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath "$PSScriptRoot/../..").Path
$temp = Join-Path $root ('.local/offline-' + [guid]::NewGuid().ToString('N'))
New-Item -Path $temp -ItemType Directory | Out-Null
Copy-Item -LiteralPath "$root/build.ps1" -Destination $temp
Copy-Item -LiteralPath "$root/app" -Destination $temp -Recurse
$manifest = Join-Path $temp 'app/src/main/AndroidManifest.xml'
$xml = [IO.File]::ReadAllText($manifest).Replace('package="cn.shijian.shiqian"', 'package="cn.shijian.shiqian.offline"')
$xml = $xml.Replace('android:name=".MainActivity"', 'android:name="cn.shijian.shiqian.MainActivity"')
$xml = $xml.Replace('<uses-permission android:name="android.permission.INTERNET" />',
    '<instrumentation android:name="cn.shijian.shiqian.OfflineChecks" android:targetPackage="cn.shijian.shiqian.offline" />')
if ($xml.Contains('android.permission.INTERNET') -or !$xml.Contains('cn.shijian.shiqian.offline')) {
    throw 'Offline test manifest did not match'
}
[IO.File]::WriteAllText($manifest, $xml, [Text.Encoding]::UTF8)
Copy-Item -LiteralPath "$PSScriptRoot/OfflineChecks.java" -Destination "$temp/app/src/main/java/cn/shijian/shiqian/"
$sdk = "$root/.local/sdk"
if (!(Test-Path -LiteralPath $sdk)) { $sdk = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
& "$temp/build.ps1" -SdkRoot $sdk
Write-Output "Offline build: $temp"
