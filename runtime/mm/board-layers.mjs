import {backgroundDocument} from './eda.mjs'
import {saveAndReopen} from './engine.mjs'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'

export function validateLayers(count = 2) {
  if (![2, 4, 6, 8].includes(count)) throw Error('请选择双层、四层、六层或八层')
  return count
}

const countCode = `return (await eda.pcb_Layer.getAllLayers()).filter(layer =>
  layer.layerStatus && ['SIGNAL','PLANE'].includes(layer.type)).length`

export async function initializeLayers(host, count) {
  validateLayers(count)
  const read = async () => (await backgroundDocument(host, countCode, {kind:'pcb'})).result
  if (await read() !== count) {
    await backgroundDocument(host, `return await eda.pcb_Layer.setTheNumberOfCopperLayers(${count})`, {kind:'pcb', write:true})
  }
  await saveAndReopen(host, 'pcb')
  const actual = await read()
  if (actual !== count) throw Error('嘉立创回读为 ' + actual + ' 层')
  return actual
}

export async function configureNewBoard(eda, project, count) {
  const config = {copperLayers:count}
  try {
    config.verifiedLayers = await eda.exclusive(async () => {
      const host = eda.schematicHost()
      if (!project.uuid || host.uuid !== project.uuid) throw Error('当前工程已切换')
      return initializeLayers(host, count)
    })
  } catch (error) {
    config.warning = '工程已创建，' + count + ' 层设置待核对。' + error.message
  }
  try {
    writeFileSync(join(project.workspacePath,'设计','板层.json'), JSON.stringify(config,null,2))
  } catch (error) {
    config.warning = '工程已创建，保存板层记录失败。' + error.message
  }
  return {...project,...config}
}
