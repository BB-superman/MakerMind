export const MAKERMIND_DESIGN_REFRESH_EVENT = 'makermind:design-refresh'

export type MakerMindDesignPage = {
  id: string
  name: string
}

export type MakerMindDesignBoard = {
  id: string
  name: string
  schematic: {
    id: string
    name: string
    pages: MakerMindDesignPage[]
  } | null
  pcb: {
    id: string
    name: string
  } | null
}

export type MakerMindDesignDocument = {
  id: string
  tabId: string
  type: number
  name: string
}

export type MakerMindDesignStructure = {
  project: {
    uuid: string
    name: string
    path?: string
    draft?: boolean
  } | null
  boards: MakerMindDesignBoard[]
  currentDocument: MakerMindDesignDocument | null
}

export type MakerMindDesignComponent = {
  primitiveId: string
  ref: string
  name: string
  manufacturerId: string
  footprint: string
  x?: number
  y?: number
  rotation?: number
  layer?: number
}

export type MakerMindLiveDesign = MakerMindDesignStructure & {
  components: MakerMindDesignComponent[]
  nets: string[]
  pcbLayers?: Array<{
    id: number
    name: string
    color: string
    type: string
    layerStatus: number
  }>
  selection?: {
    documentId: string
    primitiveIds: string[]
    componentRefs: string[]
    updatedAt: number
  }
  preview: {
    mime: string
    base64: string
    bytes: number
  } | null
  previewQuality?: 'fast' | 'high'
  updatedAt: number
}

export function requestMakerMindDesignRefresh(): void {
  window.dispatchEvent(new Event(MAKERMIND_DESIGN_REFRESH_EVENT))
}
