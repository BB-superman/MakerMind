param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath($Destination)
if(Test-Path $root){throw 'Choose an empty new path'}
$t="$root/resources/engineering-tools"
$py=Split-Path (Get-Content local-data/P7libs/tools.json -Raw|ConvertFrom-Json).python
function Bundle($source,$target,$exclude=@()){
  Write-Output $target
  robocopy $source $target /E /XJ /MT:12 /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD .git __pycache__ @exclude /XF *.pyc | Out-Null
  if($LASTEXITCODE -ge 8){throw "Copy failed: $source"}
}
Bundle 'dist/MakerMind-0.2' $root
Copy-Item 'local-data/Install/MakerMind-0.2/MakerMind.exe' $root
foreach($part in 'lib','fw','cad','em37'){Bundle "local-data/P9/$part" "$t/P9/$part"}
foreach($part in 'eext-paden-integration-HEAD/paden-service','pcb-thermal-lab-HEAD/pcbthermal','gerber2ems-HEAD/src'){
  Bundle "local-data/P9/$part" "$t/P9/$part"
}
foreach($part in 'eext-paden-integration-HEAD','pcb-thermal-lab-HEAD','gerber2ems-HEAD','KiPIDA-HEAD'){
  New-Item -ItemType Directory -Force "$t/P9/$part" | Out-Null
  Copy-Item "local-data/P9/$part/LICENSE" "$t/P9/$part" -Force
}
Copy-Item 'local-data/P9/KiPIDA-HEAD/solver.py' "$t/P9/KiPIDA-HEAD" -Force
Bundle 'local-data/P7libs/python' "$t/P7libs/python"
foreach($part in 'P9','P7libs'){Set-Content "$t/$part/tools.json" '{}' -Encoding utf8NoBOM}
foreach($part in 'ato','elec','cad'){
  $base="$t/V04/tools/$part"
  Bundle $py $base @('site-packages','Scripts')
  Bundle "local-data/V04/tools/$part/Lib/site-packages" "$base/Lib/site-packages"
}
Bundle $py "$t/python" @('Scripts','artifact_tool_v2')
foreach($part in 'PrusaSlicer-2.9.8','openscad-2021.01','BOSL2-*'){
  $name=(Get-Item "local-data/V04/tools/$part").Name
  Bundle "local-data/V04/tools/$name" "$t/V04/tools/$name"
}
Copy-Item local-data/V04/tools/calculators.mjs "$t/V04/tools"
Bundle 'local-data/V04/repos/kicadStepUpMod/fcad_parser' "$t/V04/repos/kicadStepUpMod/fcad_parser"
Bundle 'local-data/V04/repos/YAPP_Box' "$t/V04/repos/YAPP_Box" @('STL','examples','docs')
New-Item -Type Directory "$t/freerouting-265d36" | Out-Null
Copy-Item local-data/freerouting-265d36/freerouting-cli.exe "$t/freerouting-265d36"
foreach($part in 'python3','platforms','packages'){
  Bundle "$env:USERPROFILE/.platformio/$part" "$t/pio/$part"
}
Bundle "$env:USERPROFILE/.platformio/penv/Lib/site-packages" "$t/pio/python3/Lib/site-packages"
foreach($lib in 'sympy','mpmath','networkx'){
  foreach($folder in Get-ChildItem "$env:APPDATA/Python/Python312/site-packages/$lib*" -Directory){
    Bundle $folder.FullName "$t/P7libs/python/$($folder.Name)"
  }
}
Set-Content "$t/python/Lib/site-packages/makermind.pth" '../../../P9/lib' -Encoding ascii
Write-Output 'Bundle ready'
exit 0
