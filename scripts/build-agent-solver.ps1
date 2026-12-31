param([string]$Upstream = 'local-data/easyeda-agent-568b5437',
      [string]$Go = 'local-data/ea-toolchain/go/bin/go.exe')
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path $Upstream).Path
$compiler = (Get-Command $Go).Source
$revision = git -C $repo rev-parse HEAD
if ($revision -ne '568b54373ee99efe3813911213ef2f5a879b81ef') { throw 'Unexpected easyeda-agent revision' }
$changes = git -C $repo status --porcelain -- pkg cmd internal go.mod go.sum
if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Upstream source is modified' }
$runtime = (Resolve-Path "$PSScriptRoot/../runtime/mm").Path
$targets = @{'agent-solver.exe'="$PSScriptRoot/agent-solver.go";'easyeda-offline.exe'='./cmd/easyeda'}
foreach ($target in $targets.Keys) {
    $outputFile = Join-Path $runtime $target
    & $compiler -C $repo build -trimpath -o "$outputFile.new" $targets[$target]
    if ($LASTEXITCODE -ne 0) { throw "Build failed for $target" }
    [IO.File]::Move("$outputFile.new", $outputFile, $true)
}
