$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & "$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe /win32icon:Patina.ico /platform:x64 /optimize+ /out:Patina.exe /resource:update-public.txt,Publisher /r:System.Web.Extensions.dll /r:System.Net.Http.dll source\Updates.cs /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll source\Patina.cs source\Loop.cs
    if ($LASTEXITCODE -ne 0) {throw 'Compile failed'}
} finally { Pop-Location }

