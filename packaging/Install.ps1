$ErrorActionPreference='Stop'
$src=Join-Path $PSScriptRoot 'MakerMind-0.2'
$target=Join-Path $env:LOCALAPPDATA 'Programs\MakerMind-0.2'
if(Test-Path -LiteralPath $target){throw "Already installed at $target"}
if(!(Test-Path -LiteralPath "$src\resources\app.asar")){throw 'Missing resources'}
Copy-Item -LiteralPath $src -Destination $target -Recurse
Write-Output $target
