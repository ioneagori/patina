param([string]$RuntimeDir, [string]$Python='python')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path $root ('build/win-' + [guid]::NewGuid())
$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $stage,$out | Out-Null
Copy-Item -LiteralPath "$root/web" -Destination "$stage/app" -Recurse
Copy-Item "$PSScriptRoot/overrides/*" "$stage/app/" -Force
Copy-Item "$PSScriptRoot/source" "$stage/source" -Recurse
Copy-Item "$PSScriptRoot/README.txt","$root/assets/Patina.ico","$root/assets/update-public.txt","$root/licenses/Windows-classic-samples-LICENSE.txt" $stage
Copy-Item "$root/LICENSE" "$stage/Patina-LICENSE.txt"
if (!$RuntimeDir) {
    $version='1.0.4370.26'
    $sdk = "$stage-sdk"
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile "$sdk.zip"
    Expand-Archive -LiteralPath "$sdk.zip" -DestinationPath $sdk
    $lib = Get-ChildItem "$sdk/lib/net4*/Microsoft.Web.WebView2.WinForms.dll" | Select-Object -First 1
    if (!$lib) { throw 'No .NET Framework WebView2 assemblies' }
    Copy-Item $lib.FullName,"$($lib.DirectoryName)/Microsoft.Web.WebView2.Core.dll","$sdk/runtimes/win-x64/native/WebView2Loader.dll","$sdk/LICENSE.txt","$sdk/NOTICE.txt" $stage
} else {
    foreach ($file in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','LICENSE.txt','NOTICE.txt') {
        Copy-Item -LiteralPath (Join-Path $RuntimeDir $file) -Destination $stage
    }
}
& "$stage/source/Build.ps1"
Push-Location $out
try {
    & $Python "$stage/source/Package.py" $stage
    if ($LASTEXITCODE -ne 0) { throw 'Installer packaging failed' }
} finally { Pop-Location }
Write-Host "Staged app in $stage"
