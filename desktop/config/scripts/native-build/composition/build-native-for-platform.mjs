import { spawnSync } from 'node:child_process'
import { forwardSynchronousChildFailure } from '../../synchronous-child-process-result.mjs'

if (process.platform !== 'win32') throw new Error('MakerMind requires Windows')
runNodeScript('config/scripts/native-build/windows/build-windows-cli-launcher.mjs')
runNodeScript('config/scripts/native-build/windows/build-windows-agent-hook.mjs')

function runNodeScript(scriptPath) {
  const result = spawnSync(process.execPath, [scriptPath], { stdio: 'inherit' })
  forwardSynchronousChildFailure(result)
}
