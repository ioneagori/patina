# PowerShell 7 on the release machine. The private key never leaves Windows CSP.
param([switch]$Initialize)
$ErrorActionPreference='Stop'
$provider=[System.Security.Cryptography.CspParameters]::new(24)
$provider.KeyContainerName='Patina-Release-Channel-1'
$provider.Flags=if($Initialize){[System.Security.Cryptography.CspProviderFlags]::UseNonExportableKey}else{[System.Security.Cryptography.CspProviderFlags]::UseExistingKey}
$rsa=[System.Security.Cryptography.RSACryptoServiceProvider]::new(3072,$provider)
try {
  $rsa.PersistKeyInCsp=$true
  $public=[Convert]::ToBase64String($rsa.ExportRSAPublicKey())
  $identity=Join-Path $PSScriptRoot 'assets/update-public.txt'
  if($Initialize -and !(Test-Path $identity)){
    Set-Content -LiteralPath $identity -Value $public -Encoding ascii
    Write-Output 'Update verifier initialized.'
    return
  }
  if((Get-Content -Raw $identity).Trim() -cne $public){throw 'Unexpected publisher key.'}
  $version=[version]([regex]::Match((Get-Content -Raw "$PSScriptRoot/macos/Info.plist"),'CFBundleShortVersionString</key><string>([0-9.]+)').Groups[1].Value)
  $build=$version.Major*1000000+$version.Minor*1000+$version.Build
  $files=[ordered]@{}
  foreach($f in (Get-ChildItem -File "$PSScriptRoot/web" | Sort-Object Name)){
    if($f.Name -cnotmatch '^[a-z0-9-]+\.(html|css|js)$'){throw 'Unexpected file'}
    $files[$f.Name]=[Convert]::ToBase64String([IO.File]::ReadAllBytes($f.FullName))
  }
  $payload=[Text.Encoding]::UTF8.GetBytes((@{channel='patina-ui-1';build=$build;files=$files}|ConvertTo-Json -Compress -Depth 4))
  $signature=$rsa.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
  if(!$rsa.VerifyData($payload,$signature,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)){throw 'Signature mismatch'}
  $bundle=@{signature=[Convert]::ToBase64String($signature);payload=[Convert]::ToBase64String($payload)}
  $bundle | ConvertTo-Json -Compress | Set-Content -LiteralPath "$PSScriptRoot/dist/Patina-live-v1.json" -Encoding utf8NoBOM
  Write-Output "Signed channel 1 build $build, $($files.Count) files."
}finally{$rsa.Dispose()}
