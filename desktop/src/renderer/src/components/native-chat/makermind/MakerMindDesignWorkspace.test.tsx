// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindDesignWorkspace } from './MakerMindDesignWorkspace'
import {
  makerMindReferences,
  resetMakerMindReferencesForTests,
  setMakerMindVisibleChatScope
} from '@/lib/makermind-chat-references'

const originalMakerMind = window.makerMind
afterEach(() => {
  cleanup()
  window.makerMind = originalMakerMind
  resetMakerMindReferencesForTests()
})

function snapshot(x: number) {
  return {
    project: { uuid: 'p1', name: 'Live fixture', path: 'D:/Live.eprj3' },
    boards: [
      {
        id: 'board-1',
        name: 'Board1',
        schematic: {
          id: 'sch-1',
          name: 'Schematic1',
          pages: [{ id: 'page-1', name: 'P1' }]
        },
        pcb: { id: 'pcb-1', name: 'PCB1' }
      }
    ],
    currentDocument: { id: 'pcb-1', tabId: 'pcb-1', type: 3, name: 'PCB1' },
    components: [
      {
        primitiveId: 'pcb-r1',
        ref: 'R1',
        name: '10k',
        manufacturerId: '',
        footprint: 'R0603',
        x,
        y: 150,
        rotation: 0
      }
    ],
    nets: ['GND', 'VCC'],
    preview: { mime: 'image/png', base64: 'aGVsbG8=', bytes: 5 },
    updatedAt: Date.now()
  }
}

it('adds precise chat references from table and nets, shows EDA selection and focuses EDA on demand', async () => {
  window.makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') {
      return {
        ...snapshot(160),
        selection: {
          documentId: 'pcb-1',
          primitiveIds: ['pcb-r1'],
          componentRefs: ['R1'],
          updatedAt: 1
        }
      }
    }
    if (operation === 'eda-focus-object') return { selected: true, zoomed: true, activated: true }
    return null
  })
  setMakerMindVisibleChatScope('agent-session:test', true)
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(screen.getByText('EDA')).toBeTruthy()
  fireEvent.click(screen.getByText('R1'))
  expect(makerMindReferences('agent-session:test')).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: '引用 R1' }))
  expect(makerMindReferences('agent-session:test').some((item) => item.kind === 'component')).toBe(
    true
  )
  fireEvent.click(screen.getByRole('tab', { name: '网络' }))
  fireEvent.click(screen.getByRole('button', { name: 'VCC' }))
  expect(makerMindReferences('agent-session:test').some((item) => item.kind === 'net')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '切换聊天引用' }))
  expect(makerMindReferences('agent-session:test').some((item) => item.kind === 'net')).toBe(true)
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  fireEvent.doubleClick(screen.getByText('R1'))
  await waitFor(() =>
    expect(window.makerMind).toHaveBeenCalledWith('eda-focus-object', {
      target: expect.objectContaining({
        kind: 'component',
        primitiveId: 'pcb-r1',
        ref: 'R1'
      })
    })
  )
})

it('shows the official live image, component values, PCB coordinates and updates on refresh', async () => {
  let current = snapshot(160)
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return current
    return null
  })
  window.makerMind = makerMind
  const { container } = render(<MakerMindDesignWorkspace />)

  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(screen.getByText('R1')).toBeTruthy()
  expect(screen.getByText('160.00')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '网络' }))
  expect(screen.getByText('GND')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(container.querySelector('img')?.getAttribute('src')).toContain('data:image/png;base64,')

  current = snapshot(205)
  act(() => {
    fireEvent.click(screen.getByAltText('PCB1 实时画面'))
  })
  await waitFor(() => expect(screen.getByText('205.00')).toBeTruthy())
  const row = screen.getByText('R1').closest('tr')
  expect(row?.className).toContain('bg-accent')
})

it('shows a clear empty state instead of disappearing when no project is open', async () => {
  window.makerMind = vi.fn(async () => null)
  render(<MakerMindDesignWorkspace />)

  expect(await screen.findByText('还没有打开嘉立创工程')).toBeTruthy()
  expect(screen.getByRole('button', { name: '重新读取' })).toBeTruthy()
})

it('makes a failed design read visible with the actual error', async () => {
  window.makerMind = vi.fn(async () => {
    throw new Error('CLI 超时')
  })
  render(<MakerMindDesignWorkspace />)

  expect(await screen.findByText('工程画面读取失败')).toBeTruthy()
  expect(screen.getAllByText(/CLI 超时/).length).toBeGreaterThan(0)
})

it('replaces the old project preview after project-ready without leaving stale values', async () => {
  let current = snapshot(160)
  window.makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return current
    return null
  })
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()

  current = {
    ...snapshot(205),
    project: { uuid: 'p2', name: 'Second project', path: 'D:/Second.eprj3' }
  }
  act(() => {
    window.dispatchEvent(
      new CustomEvent('makermind-project-ready', { detail: { uuid: 'p2', path: 'D:/Second.eprj3' } })
    )
  })

  await waitFor(() => expect(document.body.textContent).toContain('Second project'))
  fireEvent.click(screen.getByRole('tab', { name: '器件' }))
  expect(screen.getByText('205.00')).toBeTruthy()
  expect(screen.queryByText('160.00')).toBeNull()
})

it('shows a neutral animated progress state while a document is switching', async () => {
  window.makerMind = vi.fn(async () => null)
  const { container } = render(<MakerMindDesignWorkspace />)
  expect(await screen.findByText('还没有打开嘉立创工程')).toBeTruthy()

  act(() => {
    window.dispatchEvent(
      new CustomEvent('makermind-design-busy', {
        detail: {
          state: 'switching',
          progress: 35,
          message: '正在切换到 PCB1…',
          id: 'pcb-1',
          name: 'PCB1'
        }
      })
    )
  })

  expect(await screen.findByText('正在切换到 PCB1…')).toBeTruthy()
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('35')
  expect(container.innerHTML).toContain('bg-foreground/80')

  act(() => {
    window.dispatchEvent(
      new CustomEvent('makermind-design-busy', { detail: { state: 'done', progress: 100 } })
    )
  })
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
})

it('shows a visited document from cache immediately while the official switch completes', async () => {
  let current = snapshot(160)
  window.makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return current
    return null
  })
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()

  current = {
    ...snapshot(160),
    currentDocument: { id: 'page-1', tabId: 'page-1', type: 1, name: 'P1' },
    preview: { mime: 'image/png', base64: 'c2NoZW1hdGlj', bytes: 8 }
  }
  act(() => {
    window.dispatchEvent(
      new CustomEvent('makermind-project-ready', { detail: { uuid: 'p1', path: 'D:/Live.eprj3' } })
    )
  })
  expect(await screen.findByAltText('P1 实时画面')).toBeTruthy()

  act(() => {
    window.dispatchEvent(
      new CustomEvent('makermind-design-busy', {
        detail: {
          state: 'switching',
          progress: 20,
          message: '正在切换到 PCB1…',
          id: 'pcb-1',
          name: 'PCB1'
        }
      })
    )
  })

  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20')
  expect(screen.getByRole('img', { name: 'PCB1 实时画面' }).getAttribute('src')).toContain(
    'aGVsbG8='
  )
})

it('shows the fast preview first and upgrades it in the background with the high preview', async () => {
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') {
      return {
        ...snapshot(160),
        preview: { mime: 'image/png', base64: 'ZmFzdA==', bytes: 4 },
        previewQuality: 'fast'
      }
    }
    if (operation === 'design-preview') {
      return {
        projectUuid: 'p1',
        documentId: 'pcb-1',
        preview: { mime: 'image/png', base64: 'aGlnaA==', bytes: 5 },
        previewQuality: 'high',
        updatedAt: Date.now()
      }
    }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect((await screen.findByAltText('PCB1 实时画面')).getAttribute('src')).toContain('ZmFzdA==')

  fireEvent.click(screen.getByAltText('PCB1 实时画面'))

  await waitFor(() =>
    expect(screen.getByAltText('PCB1 实时画面').getAttribute('src')).toContain('aGlnaA==')
  )
  expect(makerMind).toHaveBeenCalledWith(
    'design-preview',
    expect.objectContaining({ mode: '2d', quality: 'high' })
  )
})

it('runs the local review only on demand and shows evidence-linked findings in the inspector', async () => {
  const report = {
    id: 'review-1',
    generatedAt: Date.now(),
    trigger: 'user',
    project: { uuid: 'p1', name: 'Live fixture', path: 'D:/Live.eprj3' },
    summary: {
      status: 'failed',
      passed: false,
      errors: 1,
      warnings: 0,
      info: 0,
      total: 1
    },
    stats: { boards: 1, pages: 1, components: 1, nets: 2, pcbComponents: 1, pcbNets: 2 },
    findings: [
      {
        id: 'MM-DUPLICATE-REF:component:R1',
        ruleId: 'MM-DUPLICATE-REF',
        category: 'annotation-and-bom',
        severity: 'error',
        title: '位号 R1 重复',
        message: '工程中发现 2 个位号均为 R1 的器件。',
        objects: [{ kind: 'component', ref: 'R1', pageName: 'P1' }],
        suggestion: '在嘉立创 EDA 中修改重复位号。',
        confidence: 'deterministic',
        evidenceSource: 'topology'
      }
    ],
    officialChecks: { schematicDrcRuns: 1, pcbDrcRuns: 1 }
  }
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') return snapshot(160)
    if (operation === 'review-get') return null
    if (operation === 'review-run') return report
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(makerMind).not.toHaveBeenCalledWith('review-run')

  fireEvent.click(screen.getByRole('tab', { name: '体检' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('review-get'))
  expect(await screen.findByText('尚未运行工程体检')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '运行体检' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('review-run'))
  expect(await screen.findByText('位号 R1 重复')).toBeTruthy()
  expect(screen.getByText('MM-DUPLICATE-REF')).toBeTruthy()
  expect(screen.getByText('R1 · P1')).toBeTruthy()
  expect(screen.getByText('发现 1 项错误')).toBeTruthy()
})

it('loads BOM only on demand, keeps unknown price explicit and highlights the group in EDA', async () => {
  const bom = {
    schemaVersion: 1,
    generatedAt: Date.now(),
    project: { uuid: 'p1', name: 'Live fixture' },
    rows: [
      {
        key: 'value:10k|r0603|dnp:no',
        refs: ['R1'],
        quantity: 1,
        fittedQuantity: 1,
        dnp: false,
        value: '10k',
        footprint: 'R0603',
        mpn: '',
        manufacturer: '',
        missingMpn: true,
        issues: ['missing-mpn', 'unknown-evidence'],
        price: { status: 'unknown', amount: null, currency: null },
        package: { code: 'R0603', pinCount: null, source: 'easyda-footprint' },
        quality: {
          status: 'unknown',
          score: null,
          trusted: false,
          issues: ['未导入该器件的数据手册证据']
        },
        evidenceSource: { kind: 'none', version: '', importedAt: null },
        alternates: []
      },
      {
        key: 'value:20k|r0603|dnp:yes',
        refs: ['R2'],
        quantity: 1,
        fittedQuantity: 0,
        dnp: true,
        value: '20k',
        footprint: 'R0603',
        mpn: 'RC0603FR-0720KL',
        manufacturer: 'Yageo',
        missingMpn: false,
        issues: ['dnp'],
        price: { status: 'unknown', amount: null, currency: null },
        package: { code: 'R0603', pinCount: 2, source: 'datasheet' },
        quality: { status: 'verified', score: 82, trusted: true, issues: [] },
        evidenceSource: {
          kind: 'kicad-happy-datasheet-extraction',
          version: '1.4/1.0',
          importedAt: 1
        },
        alternates: [{ mpn: 'ALT-20K', manufacturer: 'Example' }]
      }
    ],
    excluded: [],
    summary: {
      bomComponents: 2,
      fittedQuantity: 1,
      lineCount: 2,
      dnpComponents: 1,
      missingMpnLines: 1,
      unknownEvidenceLines: 1,
      trustedEvidenceLines: 1,
      lowQualityLines: 0,
      priceStatus: 'unknown'
    }
  }
  const makerMind = vi.fn(async (operation: string) => {
    if (operation === 'design-live') {
      return {
        ...snapshot(160),
        selection: {
          documentId: 'pcb-1',
          primitiveIds: ['pcb-r1'],
          componentRefs: ['R1'],
          updatedAt: 1
        }
      }
    }
    if (operation === 'bom-get') return bom
    if (operation === 'bom-highlight') {
      return { selectedRefs: ['R1'], skippedRefs: [], zoomed: true, selected: true }
    }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(makerMind).not.toHaveBeenCalledWith('bom-get', expect.anything())

  fireEvent.click(screen.getByRole('tab', { name: 'BOM' }))
  expect(await screen.findByText('尚未读取当前工程 BOM')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '读取 BOM' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('bom-get', { fresh: true }))
  expect(await screen.findByText('缺少制造商料号')).toBeTruthy()
  expect(screen.getByText('DNP')).toBeTruthy()
  expect(screen.getByText('RC0603FR-0720KL')).toBeTruthy()
  expect(screen.getByText('可信 82')).toBeTruthy()
  expect(screen.getAllByText('未知').length).toBeGreaterThanOrEqual(2)
  expect(screen.getByText('EDA 选中')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '在嘉立创 EDA 中定位 R1' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith('bom-highlight', { refs: ['R1'] })
  )
  expect(await screen.findByText('已在嘉立创 EDA 选中 R1')).toBeTruthy()
})

it('runs the M5 pipeline only manually, records local issue/signoff state and shows release gate', async () => {
  const signoff = {
    projectUuid: 'p1',
    pipelineId: 'pipeline-1',
    items: [
      { id: 'reviewed', label: '已复核工程体检结果', required: true, status: 'pending', comment: '' },
      { id: 'bom-evidence', label: '已复核 BOM 与证据未知项', required: true, status: 'pending', comment: '' },
      { id: 'release-scope', label: '已确认发布范围与排除项', required: true, status: 'pending', comment: '' }
    ]
  }
  const report = {
    id: 'pipeline-1',
    generatedAt: Date.now(),
    project: { uuid: 'p1', name: 'Live fixture' },
    profile: { id: 'default', name: '默认工程审查' },
    trigger: 'manual',
    checks: [
      { id: 'review.local', label: '本地结构规则与证据化体检', status: 'failed' as const },
      {
        id: 'official.pcb-drc',
        label: '嘉立创官方 PCB DRC',
        status: 'api-limited' as const
      },
      {
        id: 'manufacturing.export',
        label: '制造文件导出验证',
        status: 'not-run' as const,
        reason: '官方导出尚未验证'
      }
    ],
    summary: { status: 'failed' },
    reviewItems: [
      {
        id: 'p1:finding-1',
        ruleId: 'MM-DUPLICATE-REF',
        severity: 'error' as const,
        title: '位号 R1 重复',
        message: '工程中存在重复位号',
        status: 'open' as const,
        comment: '',
        active: true
      }
    ],
    signoff
  }
  const manifest = {
    id: 'rel-12345678',
    directory: 'D:/releases/rel-12345678',
    createdAt: Date.now(),
    gate: {
      status: 'blocked' as const,
      productionReady: false,
      failedChecks: ['review.local'],
      incompleteChecks: ['manufacturing.export'],
      openErrorItems: ['p1:finding-1'],
      pendingSignoffs: ['reviewed', 'bom-evidence', 'release-scope']
    },
    artifacts: [
      { path: 'bom/bom.csv', type: 'bom', size: 100, sha256: 'a'.repeat(64) }
    ],
    exclusions: [{ type: 'manufacturing', status: 'not-run', reason: '官方导出未验证' }]
  }
  const makerMind = vi.fn(async (operation: string, args?: unknown) => {
    if (operation === 'design-live') return snapshot(160)
    if (operation === 'pipeline-get') return report
    if (operation === 'pipeline-run') return report
    if (operation === 'review-signoff-update') {
      const input = args as { itemId: string }
      return {
        ...signoff,
        items: signoff.items.map((item) =>
          item.id === input.itemId ? { ...item, status: 'signed' } : item
        )
      }
    }
    if (operation === 'review-item-update') {
      const input = args as { status: string; comment: string }
      return {
        ...report.reviewItems[0],
        status: input.status,
        comment: input.comment
      }
    }
    if (operation === 'release-build') return manifest
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(makerMind).not.toHaveBeenCalledWith('pipeline-run', expect.anything())

  fireEvent.click(screen.getByRole('tab', { name: '发布' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('pipeline-get'))
  expect(await screen.findByText(/默认工程审查/)).toBeTruthy()
  expect(screen.getByText('接口受限')).toBeTruthy()
  expect(screen.getByText('未运行')).toBeTruthy()
  expect(screen.getByText('失败')).toBeTruthy()

  const signButtons = screen.getAllByRole('button', { name: '签核' })
  fireEvent.click(signButtons[0])
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith(
      'review-signoff-update',
      expect.objectContaining({ itemId: 'reviewed', status: 'signed' })
    )
  )

  fireEvent.change(screen.getByLabelText('设置 MM-DUPLICATE-REF 状态'), {
    target: { value: 'waived' }
  })
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith(
      'review-item-update',
      expect.objectContaining({ id: 'p1:finding-1', status: 'waived' })
    )
  )

  fireEvent.click(screen.getByRole('button', { name: '生成发布包' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('release-build', { profileId: 'default' }))
  expect(await screen.findByText('发布包 rel-12345678')).toBeTruthy()
  expect(screen.getByText('已阻止')).toBeTruthy()
  expect(screen.getByText(/生产就绪：否/)).toBeTruthy()
})

it('runs the fixed divider simulation bench and shows measured and hand-calculated values', async () => {
  const makerMind = vi.fn(async (operation: string, args?: unknown) => {
    if (operation === 'design-live') return snapshot(160)
    if (operation === 'simulation-capabilities') {
      return {
        local: { available: true, name: 'ngspice', version: '47', status: 'available' },
        official: {
          available: false,
          status: 'unverified',
          error: '官方接口未返回可运行的 Ngspice 网表文件'
        }
      }
    }
    if (operation === 'simulation-run') {
      expect(args).toEqual({
        analysis: 'divider-dc',
        vin: '10',
        r1: '10k',
        r2: '10k'
      })
      return {
        id: 'sim-1',
        generatedAt: Date.now(),
        status: 'passed',
        request: { analysis: 'divider-dc', vin: 10, r1: 10000, r2: 10000 },
        engine: { name: 'ngspice', version: '47' },
        measured: { vout: 5 },
        handCalculation: { vout: 5 },
        comparison: { status: 'passed', absoluteError: 0 },
        verified: true
      }
    }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '仿真' }))
  fireEvent.click(screen.getByRole('button', { name: '检测仿真能力' }))
  expect(await screen.findByText('可用 47')).toBeTruthy()
  expect(screen.getByText(/官方接口未返回可运行的 Ngspice 网表文件/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '运行分压器' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith(
      'simulation-run',
      expect.objectContaining({ analysis: 'divider-dc', vin: '10', r1: '10k', r2: '10k' })
    )
  )
  expect(await screen.findByText('仿真结果 · divider-dc')).toBeTruthy()
  expect(screen.getByText('通过')).toBeTruthy()
  expect(screen.getByText('vout：')).toBeTruthy()
  expect(screen.getByText('手算 vout：')).toBeTruthy()
})

it('shows cross-domain findings, creates a fixed candidate and compiles firmware explicitly', async () => {
  const project = { uuid: 'p1', name: 'Live fixture' }
  const baseReport = {
    id: 'cross-report-1',
    generatedAt: Date.now(),
    versionId: 'cross-v1',
    parentVersionId: 'cross-v0',
    project,
    version: {
      id: 'cross-v1',
      label: 'v02-conflict',
      fingerprint: 'a'.repeat(64)
    },
    status: 'failed' as 'passed' | 'failed',
    verified: false,
    checks: [
      { id: 'structure.clearance', status: 'failed' },
      { id: 'structure.cad', status: 'passed' },
      { id: 'firmware.compile', status: 'not-run' }
    ],
    findings: [
      {
        id: 'CUTOUT_STANDOFF_INTERFERENCE:sw1-button:MH2',
        code: 'CUTOUT_STANDOFF_INTERFERENCE',
        severity: 'error',
        message: '开孔 sw1-button（SW1）与固定柱 MH2 干涉 3.950mm',
        suggestion: '将 SW1 移离 MH2'
      }
    ],
    enclosure: {
      status: 'passed',
      artifacts: [
        { name: 'assemblyStep', size: 69604, sha256: 'b'.repeat(64) },
        { name: 'lidStl', size: 26084, sha256: 'c'.repeat(64) }
      ],
      parameters: {
        wallMm: 2.4,
        standoffs: [
          {
            ref: 'MH1',
            xMm: -34.798,
            yMm: -24.638,
            outerDiameterMm: 6,
            holeDiameterMm: 3.2
          }
        ],
        cutouts: [
          {
            id: 'sw1-button',
            targetRef: 'SW1',
            xMm: 29.21,
            yMm: 0,
            diameterMm: 6.5
          }
        ]
      },
      result: {
        dimensions: { outerWidthMm: 89.28, outerDepthMm: 68.96 },
        openings: [
          {
            id: 'sw1-button',
            targetRef: 'SW1',
            matched: true,
            expected: { xMm: 29.21, yMm: 0, diameterMm: 6.5 },
            measured: { xMm: 29.21, yMm: 0, distanceMm: 0 }
          }
        ]
      }
    },
    firmware: {
      status: 'passed',
      projectStatus: 'passed',
      onDevice: 'not-run',
      project: { board: 'esp32dev', environment: 'esp32dev' },
      compile: null as { status: string; elapsedMs: number } | null
    }
  }
  let current: typeof baseReport = baseReport
  const makerMind = vi.fn(async (operation: string, args?: unknown) => {
    if (operation === 'design-live') return snapshot(160)
    if (operation === 'cross-domain-list') {
      return {
        activeVersionId: current.versionId,
        versions: [{ id: current.versionId, label: current.version.label, status: current.status }]
      }
    }
    if (operation === 'cross-domain-report') {
      return (args as { id?: string })?.id === current.versionId ? current : null
    }
    if (operation === 'cross-domain-autofix') {
      current = {
        ...current,
        id: 'cross-report-2',
        versionId: 'cross-v2',
        version: { ...current.version, id: 'cross-v2', label: 'v02-conflict-fix' },
        status: 'passed' as const,
        verified: true,
        findings: [],
        checks: current.checks.map((item) =>
          item.id === 'structure.clearance' ? { ...item, status: 'passed' } : item
        )
      }
      return { applied: true, fixedVersion: { id: 'cross-v2' }, report: current }
    }
    if (operation === 'cross-domain-compile-firmware') {
      current = {
        ...current,
        firmware: {
          ...current.firmware,
          compile: { status: 'passed', elapsedMs: 1200 }
        }
      }
      return current.firmware.compile
    }
    return null
  })
  window.makerMind = makerMind
  render(<MakerMindDesignWorkspace />)
  expect(await screen.findByAltText('PCB1 实时画面')).toBeTruthy()
  expect(screen.getByRole('button', { name: '打开跨专业协同检查' })).toBeTruthy()

  fireEvent.click(screen.getByRole('tab', { name: '协同' }))
  await waitFor(() => expect(makerMind).toHaveBeenCalledWith('cross-domain-list', { limit: 20 }))
  expect(await screen.findByText(/协同版本 v02-conflict/)).toBeTruthy()
  expect(screen.getByLabelText('外壳俯视预览')).toBeTruthy()
  expect(screen.getByText('SW1 · Ø6.5')).toBeTruthy()
  expect(screen.getByText(/CUTOUT_STANDOFF_INTERFERENCE/)).toBeTruthy()
  expect(screen.getByText(/干涉 3\.950mm/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '修复候选' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith(
      'cross-domain-autofix',
      expect.objectContaining({
        id: 'cross-v1',
        findingId: 'CUTOUT_STANDOFF_INTERFERENCE:sw1-button:MH2'
      })
    )
  )
  expect(await screen.findByText(/修复候选已重新生成并回读通过/)).toBeTruthy()
  expect(screen.getByText('未发现约束冲突')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '编译固件' }))
  await waitFor(() =>
    expect(makerMind).toHaveBeenCalledWith('cross-domain-compile-firmware', {
      id: 'cross-v2'
    })
  )
  expect(await screen.findByText(/未进行烧录或硬件运行/)).toBeTruthy()
  expect(makerMind).not.toHaveBeenCalledWith(
    'cross-domain-create',
    expect.anything()
  )
})
