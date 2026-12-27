$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force dist,upstream | Out-Null
if(!(Test-Path upstream/webview.zip)){Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile upstream/webview.zip}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead("$PWD/upstream/webview.zip")
try{foreach($f in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt'){
[IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($f),"$PWD/dist\"+[IO.Path]::GetFileName($f),$true)
}}finally{$zip.Dispose()}
foreach($f in 'index.html','app.ico','style.css','layout.js','app.js','ORCA-LICENSE.txt'){[IO.File]::Copy("$PWD/src\$f","$PWD/dist\$f",$true)}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:src\app.ico /out:dist\MakerMind.exe /r:dist\Microsoft.Web.WebView2.Core.dll /r:dist\Microsoft.Web.WebView2.WinForms.dll src\Desktop.cs
if($LASTEXITCODE){throw 'Build failed'}

