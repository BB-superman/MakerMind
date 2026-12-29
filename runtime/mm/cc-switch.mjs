import { createHash } from 'node:crypto'
import { closeSync, openSync, readSync } from 'node:fs'
import { basename } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parse as parseToml } from 'smol-toml'

const IMAGE_MODEL_PATTERN =
  /^(?:gpt-image|dall-e|imagen|flux|stable-diffusion|sdxl|midjourney|seedream|kolors|wanx|recraft|ideogram)/i

function stringValue(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function firstString(...values) {
  for (const value of values) {
    const text = stringValue(value)
    if (text) return text
  }
  return ''
}

function parseJson(value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function parseTomlText(value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    return parseToml(value)
  } catch {
    return {}
  }
}

function collectSecret(...values) {
  for (const value of values) {
    const text = stringValue(value)
    if (text) return text
  }
  return ''
}

function collectSecretsFromObjects(...values) {
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    for (const [key, item] of Object.entries(value)) {
      if (/(api.?key|auth.?token|access.?token|secret|password)/i.test(key)) {
        const text = stringValue(item)
        if (text) return text
      }
    }
  }
  return ''
}

export function isLocalBaseUrl(raw) {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
}

/**
 * Convert a provider base URL to the root MakerMind expects. The request layer
 * appends /chat/completions, so an already configured endpoint suffix is removed.
 */
export function normalizeBaseUrl(raw) {
  const text = stringValue(raw)
  if (!text) return ''
  let url
  try {
    url = new URL(text)
  } catch {
    return ''
  }
  if (url.username || url.password || url.search || url.hash) return ''
  if (!(url.protocol === 'https:' || isLocalBaseUrl(url.href))) return ''
  let pathname = url.pathname.replace(/\/+$/, '')
  pathname = pathname.replace(/\/chat\/completions$/i, '')
  url.pathname = pathname || '/'
  return url.toString().replace(/\/$/, '')
}

function normalizeModels(value, preferred = '') {
  const models = []
  const add = (item) => {
    const model = firstString(
      typeof item === 'string' ? item : item?.id,
      typeof item === 'string' ? '' : item?.model,
      typeof item === 'string' ? '' : item?.name,
    )
    if (model && !models.includes(model)) models.push(model)
  }
  if (Array.isArray(value)) {
    for (const item of value) add(item)
  } else if (value && typeof value === 'object') {
    for (const [id, detail] of Object.entries(value)) {
      if (detail && typeof detail === 'object' && (detail.id || detail.model)) add({ ...detail, id: detail.id || id })
      else if (id) add(id)
    }
  }
  const defaultModel = stringValue(preferred)
  if (defaultModel && !models.includes(defaultModel)) models.unshift(defaultModel)
  else if (defaultModel) models.sort((left, right) => (left === defaultModel ? -1 : right === defaultModel ? 1 : 0))
  return models
}

function appPriority(appType, explicitChat = false) {
  if (explicitChat) return 100
  return { hermes: 90, mcode: 80, opencode: 70, codex: 60, grokbuild: 55 }[appType] || 20
}

function unsupportedRow(reason) {
  return { group: null, reason }
}

function candidateGroup(row, meta) {
  const app = stringValue(row.app_type).toLowerCase()
  const settings = parseJson(row.settings_config)
  const metaFormat = stringValue(meta.apiFormat).toLowerCase()
  const make = (base, key, models, options = {}) => ({
    app,
    providerId: stringValue(row.id),
    name: firstString(row.name, options.name, app),
    base: stringValue(base),
    key: stringValue(key),
    models: normalizeModels(models, options.defaultModel),
    enabled: options.enabled !== false,
    explicitChat: options.explicitChat === true || metaFormat === 'openai_chat',
    preferredModel: stringValue(options.defaultModel),
    priority: appPriority(app, options.explicitChat === true || metaFormat === 'openai_chat'),
  })

  if (app === 'claude') {
    return unsupportedRow('Claude 配置使用 Anthropic 原生协议，MakerMind 当前需要 OpenAI Chat Completions')
  }
  if (app === 'gemini') {
    return unsupportedRow('Gemini 配置使用 Google 原生协议，MakerMind 当前需要 OpenAI Chat Completions')
  }
  if (app === 'codex') {
    const config = parseTomlText(settings.config)
    const providers = config.model_providers && typeof config.model_providers === 'object' ? config.model_providers : {}
    const selectedKey = stringValue(config.model_provider)
    const provider =
      (selectedKey && providers[selectedKey]) ||
      Object.values(providers).find((item) => item && typeof item === 'object' && item.base_url)
    const wire = stringValue(provider?.wire_api).toLowerCase()
    if (wire === 'responses' || (metaFormat === 'openai_responses' && wire !== 'chat' && wire !== 'chat_completions')) {
      return unsupportedRow('Codex 配置使用 OpenAI Responses 原生协议，MakerMind 当前需要 Chat Completions')
    }
    if (wire && !['chat', 'chat_completions'].includes(wire)) {
      return unsupportedRow(`Codex 配置使用 ${wire} 协议，MakerMind 当前需要 Chat Completions`)
    }
    const auth = settings.auth && typeof settings.auth === 'object' ? settings.auth : {}
    const key = collectSecretsFromObjects(auth)
    const models = normalizeModels(
      settings.modelCatalog?.models,
      firstString(config.model, settings.modelCatalog?.default_model),
    )
    const group = make(provider?.base_url, key, models, {
      name: provider?.name,
      defaultModel: config.model,
      explicitChat: wire === 'chat' || wire === 'chat_completions' || metaFormat === 'openai_chat',
    })
    return group.models.length ? group : unsupportedRow('Codex 配置中没有可用模型')
  }
  if (app === 'grokbuild') {
    const config = parseTomlText(settings.config)
    const defaultModel = firstString(config.models?.default)
    const definitions = config.model && typeof config.model === 'object' ? config.model : {}
    const groups = []
    for (const [id, provider] of Object.entries(definitions)) {
      if (!provider || typeof provider !== 'object') continue
      const backend = stringValue(provider.api_backend || provider.wire_api).toLowerCase()
      if (backend === 'responses' || backend === 'openai_responses') {
        groups.push(unsupportedRow('GrokBuild 配置使用 OpenAI Responses 原生协议，MakerMind 当前需要 Chat Completions'))
        continue
      }
      if (backend && !['chat', 'chat_completions', 'openai_chat'].includes(backend)) {
        groups.push(unsupportedRow(`GrokBuild 配置使用 ${backend} 协议，MakerMind 当前需要 Chat Completions`))
        continue
      }
      const model = firstString(provider.model, id)
      groups.push({
        group: make(provider.base_url, provider.api_key || provider.apiKey, [model], {
          name: provider.name,
          defaultModel: model === defaultModel ? model : '',
          explicitChat: ['chat', 'chat_completions', 'openai_chat'].includes(backend),
        }),
      })
    }
    return groups.length ? groups : unsupportedRow('GrokBuild 配置中没有可解析的模型')
  }
  if (app === 'hermes') {
    const transport = stringValue(settings.transport).toLowerCase().replace(/-/g, '_')
    if (transport.includes('response')) {
      return unsupportedRow('Hermes 配置使用 OpenAI Responses 原生协议，MakerMind 当前需要 Chat Completions')
    }
    if (transport && !['chat_completions', 'openai_chat', 'openai_completions'].includes(transport)) {
      return unsupportedRow(`Hermes 配置使用 ${transport} 协议，MakerMind 当前需要 Chat Completions`)
    }
    return make(
      firstString(settings.api, settings.base_url, settings.baseURL),
      settings.api_key || settings.apiKey,
      settings.models,
      {
        name: settings.name,
        defaultModel: settings.default_model || settings.defaultModel,
        explicitChat: transport === 'chat_completions' || !transport,
      },
    )
  }
  if (app === 'mcode') {
    const api = stringValue(settings.api).toLowerCase()
    if (api.includes('response')) {
      return unsupportedRow('mcode 配置使用 Responses 协议，MakerMind 当前需要 Chat Completions')
    }
    if (api.includes('anthropic') || api.includes('gemini') || api.includes('google')) {
      return unsupportedRow('mcode 配置使用非 OpenAI 原生协议，MakerMind 当前需要 Chat Completions')
    }
    return make(
      firstString(settings.options?.baseURL, settings.options?.baseUrl, settings.baseURL),
      firstString(settings.options?.apiKey, settings.apiKey, settings.api_key),
      settings.models,
      {
        name: settings.name,
        defaultModel: settings.default_model || settings.defaultModel || settings.model,
        enabled: settings.enabled !== false,
        explicitChat: api.includes('openai') || api.includes('chat'),
      },
    )
  }
  if (app === 'opencode') {
    const packageName = stringValue(settings.package).toLowerCase()
    if (packageName.includes('response')) {
      return unsupportedRow('OpenCode 配置使用 Responses 协议，MakerMind 当前需要 Chat Completions')
    }
    if (packageName && !packageName.includes('openai')) {
      return unsupportedRow('OpenCode 配置不是 OpenAI Chat Completions 兼容提供方')
    }
    return make(
      firstString(settings.settings?.baseURL, settings.options?.baseURL, settings.baseURL),
      firstString(settings.settings?.apiKey, settings.options?.apiKey, settings.apiKey),
      settings.models,
      {
        name: settings.name,
        defaultModel: settings.default_model || settings.defaultModel || settings.model,
        explicitChat: packageName.includes('openai-compatible') || packageName.includes('openai-completions'),
      },
    )
  }

  const format = stringValue(
    metaFormat || settings.transport || settings.apiFormat || settings.api || settings.package,
  ).toLowerCase()
  if (format.includes('response')) {
    return unsupportedRow('该配置使用 Responses 协议，MakerMind 当前需要 Chat Completions')
  }
  if (format.includes('anthropic') || format.includes('gemini') || format.includes('google')) {
    return unsupportedRow('该配置使用非 OpenAI 原生协议，MakerMind 当前需要 Chat Completions')
  }
  const group = make(
    firstString(settings.base_url, settings.baseURL, settings.baseUrl, settings.api, settings.endpoint),
    firstString(
      settings.api_key,
      settings.apiKey,
      settings.key,
      settings.options?.apiKey,
      settings.settings?.apiKey,
      collectSecretsFromObjects(settings.auth),
    ),
    settings.models || settings.modelCatalog?.models || settings.model,
    {
      name: settings.name,
      defaultModel: settings.default_model || settings.defaultModel || settings.model,
      enabled: settings.enabled !== false,
      explicitChat: format.includes('chat') || format.includes('openai'),
    },
  )
  if (group.models.length || group.base || group.key) return group
  return unsupportedRow('无法识别该供应商的接口格式')
}

function stableId(base, model) {
  return 'mm-cc-' + createHash('sha256').update(base.toLowerCase() + '|' + model).digest('hex').slice(0, 20)
}

function addUnsupported(aggregate, reason) {
  const existing = aggregate.find((item) => item.reason === reason)
  if (existing) existing.count++
  else aggregate.push({ reason, count: 1 })
}

function readRows(dbPath) {
  let descriptor
  try {
    descriptor = openSync(dbPath, 'r')
    const header = Buffer.alloc(16)
    readSync(descriptor, header, 0, 16, 0)
    if (header.toString('utf8') !== 'SQLite format 3\u0000') throw Error('不是有效的 CC Switch 数据库')
  } finally {
    if (descriptor != null) closeSync(descriptor)
  }
  const database = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const columns = new Set(
      database
        .prepare('PRAGMA table_info(providers)')
        .all()
        .map((column) => String(column.name)),
    )
    for (const required of ['app_type', 'settings_config']) {
      if (!columns.has(required)) throw Error('CC Switch 数据库缺少 providers 表结构')
    }
    const optional = ['id', 'name', 'meta', 'is_current', 'sort_index', 'website_url']
    const selected = ['app_type', 'settings_config', ...optional.filter((name) => columns.has(name))]
    return database
      .prepare(`SELECT ${selected.join(', ')} FROM providers`)
      .all()
      .sort((left, right) => Number(right.is_current || 0) - Number(left.is_current || 0))
  } finally {
    database.close()
  }
}

/**
 * Read CC Switch's database and transform only OpenAI Chat Completions
 * compatible providers. Returned entries contain secrets and must stay in the
 * Electron main process; `summary` is safe to send to the renderer.
 */
export function readCcSwitchDatabase(dbPath, existingEntries = []) {
  const rows = readRows(dbPath)
  const currentRows = rows.filter((row) => Number(row.is_current) === 1)
  const currentIds = new Set(currentRows.map((row) => stringValue(row.id).toLowerCase()).filter(Boolean))
  const currentNameOnly = new Set(
    currentRows
      .filter((row) => !stringValue(row.id))
      .map((row) => stringValue(row.name).toLowerCase())
      .filter(Boolean),
  )
  const unsupportedAggregate = []
  const collected = []
  let skipped = 0
  let parsedGroups = 0

  for (const row of rows) {
    const meta = parseJson(row.meta)
    const result = candidateGroup(row, meta)
    const items = Array.isArray(result) ? result : [result]
    const groups = []
    for (const item of items) {
      if (item?.reason) {
        skipped++
        addUnsupported(unsupportedAggregate, item.reason)
      } else if (item?.group) {
        groups.push(item.group)
      } else if (item && typeof item === 'object' && Array.isArray(item.models)) {
        groups.push(item)
      }
    }
    for (const group of groups) {
      if (!group.models.length) {
        skipped++
        addUnsupported(unsupportedAggregate, '配置中没有可用模型，已跳过')
        continue
      }
      parsedGroups++
      const rowId = stringValue(row.id).toLowerCase()
      const rowCurrent = rowId
        ? currentIds.has(rowId)
        : currentNameOnly.has(stringValue(row.name).toLowerCase())
      for (const model of group.models) {
        if (!model) continue
        if (IMAGE_MODEL_PATTERN.test(model)) {
          skipped++
          addUnsupported(unsupportedAggregate, '图片生成模型不支持聊天，已跳过')
          continue
        }
        const base = normalizeBaseUrl(group.base)
        if (!base) {
          skipped++
          addUnsupported(
            unsupportedAggregate,
            group.base
              ? '接口地址不是 HTTPS 或本机 HTTP，已跳过'
              : '配置中没有接口地址，已跳过',
          )
          continue
        }
        const local = isLocalBaseUrl(base)
        const key = group.key || (local ? 'local-no-key' : '')
        if (!key) {
          skipped++
          addUnsupported(unsupportedAggregate, '远程配置缺少 API Key，已跳过')
          continue
        }
        collected.push({
          name: group.name || group.app,
          base,
          model,
          key,
          enabled: group.enabled,
          source: 'ccswitch',
          sourceApp: group.app,
          providerId: group.providerId,
          currentProvider: rowCurrent,
          preferredModel: group.preferredModel === model,
          priority: group.priority,
          hasRealKey: key !== 'local-no-key',
        })
      }
    }
  }

  // gpt_pro publishes Astra in its live catalog even when the desktop model list lags.
  // Keep this route separate from other accounts sharing the same relay.
  const astra = 'gpt-6.3-astra'
  const pro = collected.find(c => c.name === 'gpt_pro' && c.model === 'gpt-6.2-astra' &&
    c.enabled && c.hasRealKey && c.base.startsWith('https://'))
  if (pro && !collected.some(c => c.providerId === pro.providerId && c.base === pro.base && c.model === astra))
    collected.push({...pro, model:astra, preferredModel:false})
  const dedicated = c => c.name === 'gpt_pro' && c.model === astra
  const deduped = new Map()
  for (const candidate of collected) {
    const key = candidate.base.toLowerCase() + '|' + candidate.model.toLowerCase() + (dedicated(candidate) ? '|gpt_pro' : '')
    const quality =
      (candidate.currentProvider ? 1000 : 0) +
      candidate.priority +
      (candidate.hasRealKey ? 30 : 0) +
      (candidate.enabled ? 5 : 0)
    const previous = deduped.get(key)
    if (!previous || quality > previous.quality) deduped.set(key, { ...candidate, quality })
  }

  const ordered = [...deduped.values()].sort((left, right) => {
    const prioritize = c => dedicated(c) && c.enabled
    if (prioritize(left) !== prioritize(right)) return prioritize(left) ? -1 : 1
    if (left.currentProvider !== right.currentProvider) return left.currentProvider ? -1 : 1
    if (left.preferredModel !== right.preferredModel) return left.preferredModel ? -1 : 1
    if (left.enabled !== right.enabled) return left.enabled ? -1 : 1
    return (
      right.quality - left.quality ||
      left.name.localeCompare(right.name) ||
      left.model.localeCompare(right.model)
    )
  })

  let imported = 0
  let updated = 0
  const incoming = []
  for (const candidate of ordered) {
    const previous = existingEntries.find(
      (entry) =>
        entry?.source === 'ccswitch' &&
        dedicated(entry) === dedicated(candidate) &&
        normalizeBaseUrl(entry.base).toLowerCase() === candidate.base.toLowerCase() &&
        stringValue(entry.model) === candidate.model,
    )
    if (previous) updated++
    else imported++
    const defaultId = stableId(candidate.base, candidate.model)
    const ownId = dedicated(candidate) ? stableId(candidate.base, candidate.model + '|gpt_pro') : defaultId
    const id = previous?.id === defaultId && dedicated(candidate) ? ownId : previous?.id || ownId
    incoming.push({
      id,
      name: candidate.name,
      base: candidate.base,
      model: candidate.model,
      key: candidate.key,
      enabled: candidate.enabled,
      source: 'ccswitch',
      sourceApp: candidate.sourceApp,
      ...(previous?.capability ? { capability: previous.capability } : {}),
    })
  }

  const incomingIds = new Set(incoming.map((entry) => entry.id))
  const untouched = existingEntries.filter((entry) => !incomingIds.has(entry?.id) &&
    !(entry.source === 'ccswitch' && dedicated(entry) && incoming.some(c => dedicated(c) && c.base === entry.base)))
  const entries = [...incoming, ...untouched]
  const currentModel = incoming[0]
    ? {
        id: incoming[0].id,
        name: incoming[0].name,
        base: incoming[0].base,
        model: incoming[0].model,
      }
    : null

  return {
    entries,
    summary: {
      imported,
      updated,
      skipped,
      currentModel,
      sources: [...new Set(collected.map((candidate) => candidate.sourceApp))].sort(),
      unsupported: unsupportedAggregate,
      providersParsed: parsedGroups,
      dbPath,
      dbName: basename(dbPath),
    },
  }
}
