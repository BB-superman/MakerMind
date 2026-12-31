$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if ((node -p "process.platform + '-' + process.arch") -ne 'win32-x64') { throw 'MakerMind requires Windows x64' }
if((node -p "process.versions.node.split('.')[0]") -ne '24'){throw 'Use Node.js 24 x64'}
function Invoke-BuildStep([scriptblock]$Step) {
 & $Step
 if($LASTEXITCODE -ne 0){throw "Build failed $Step"}
}
Invoke-BuildStep {npm ci --prefix packaging --no-audit --no-fund}
Invoke-BuildStep {npm ci --prefix runtime --no-audit --no-fund}
$env:PATH="$pwd\packaging\node_modules\.bin;$env:PATH"
New-Item upstream/electron -ItemType Directory -Force | Out-Null
if(!(Test-Path upstream/electron.zip)){
 Invoke-BuildStep {curl.exe -fsSL --retry 2 https://github.com/electron/electron/releases/download/v45.6.1/electron-v45.6.1-win32-x64.zip -o upstream/electron.zip}
}
if((Get-FileHash upstream/electron.zip).Hash -ne 'E7677A96D51A3C6F4EB6B3D9FC68600F50720E31B9D9CE2F5AFAB1BBE091348D'){throw 'Electron hash mismatch'}
Invoke-BuildStep {tar -xf upstream/electron.zip -C upstream/electron}
$env:ELECTRON_OVERRIDE_DIST_PATH=(Resolve-Path upstream/electron).Path
$runtimeResources=Join-Path $PSScriptRoot 'local-data\Install\MakerMind-0.2\resources'
if(!(Test-Path (Join-Path $runtimeResources 'node_modules\@orca\windows-security'))){throw "MakerMind runtime resources not found at $runtimeResources"}
$env:MAKERMIND_RUNTIME_RESOURCES=$runtimeResources
Push-Location desktop
try {
 Invoke-BuildStep {pnpm install --frozen-lockfile --ignore-scripts}
 Invoke-BuildStep {pnpm run build:packages}
 Invoke-BuildStep {pnpm run build:cli}
 Invoke-BuildStep {node config/scripts/desktop-build/execution/run-electron-vite-build.mjs}
} finally {Pop-Location}
Invoke-BuildStep {node --test runtime/mm/test.mjs runtime/mm/conversations.test.mjs runtime/mm/wish-publish.test.mjs}
Invoke-BuildStep {node pack.cjs}
Invoke-BuildStep {node packaging/icon.mjs}
Copy-Item packaging/Install.ps1 dist/
Invoke-BuildStep {tar -a -cf dist/MakerMind-0.2-Windows-x64.zip -C dist MakerMind-0.2 Install.ps1}
