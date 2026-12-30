$ErrorActionPreference = 'Stop'
$revision = '624599a7b3f3783799d01cf60315669afdef4db7'
$root = Join-Path $env:LOCALAPPDATA 'MakerMind/tools/lceda-layout-skill-624599a7'
foreach ($file in 'tools/route_score.py','rules/lceda-rules.yaml') {
  $target = Join-Path $root $file
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  Invoke-WebRequest "https://raw.githubusercontent.com/staystrongluo-eng/lceda-layout-skill/$revision/$file" -OutFile $target
}
Write-Output $root
