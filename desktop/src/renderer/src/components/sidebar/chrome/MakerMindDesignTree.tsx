import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  CircuitBoard,
  FileText,
  Layers3,
  LoaderCircle,
  Plus
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { MakerMindDesignBoard, MakerMindDesignDocument } from '@/lib/makermind-design'

export function MakerMindDesignTree({
  boards,
  currentDocument,
  busyId,
  onOpen,
  onReference
}: {
  boards: MakerMindDesignBoard[]
  currentDocument: MakerMindDesignDocument | null
  busyId: string
  onOpen: (uuid: string) => void
  onReference?: (
    target:
      | { kind: 'board'; boardId: string; name: string }
      | {
          kind: 'document'
          boardId: string
          documentId: string
          documentType: 'schematic' | 'pcb'
          name: string
        }
  ) => void
}): React.JSX.Element | null {
  const [collapsedBoards, setCollapsedBoards] = useState<Set<string>>(() => new Set())
  const [collapsedSchematics, setCollapsedSchematics] = useState<Set<string>>(() => new Set())

  if (boards.length === 0) return null

  const toggle = (id: string, setter: React.Dispatch<React.SetStateAction<Set<string>>>): void => {
    setter((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div
      role="tree"
      aria-label="板子、原理图和 PCB"
      className="ml-3 mt-1 grid gap-0.5 border-l border-sidebar-border pl-2 text-xs"
    >
      {boards.map((board) => {
        const boardCollapsed = collapsedBoards.has(board.id)
        return (
          <div
            key={board.id}
            role="treeitem"
            aria-expanded={!boardCollapsed}
            className="grid gap-0.5"
          >
            <div className="flex min-h-7 items-center rounded hover:bg-accent/45">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-left"
                onClick={() => toggle(board.id, setCollapsedBoards)}
              >
                {boardCollapsed ? (
                  <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                )}
                <CircuitBoard className="size-3.5 shrink-0 text-status-success" />
                <span className="min-w-0 flex-1 truncate font-medium">{board.name}</span>
              </button>
              {onReference ? (
                <button
                  type="button"
                  title={`引用 ${board.name}`}
                  aria-label={`引用 ${board.name}`}
                  className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() =>
                    onReference({ kind: 'board', boardId: board.id, name: board.name })
                  }
                >
                  <Plus className="size-3" />
                </button>
              ) : null}
            </div>

            {!boardCollapsed ? (
              <div role="group" className="ml-2 grid gap-0.5 border-l border-sidebar-border pl-2">
                {board.schematic ? (
                  <>
                    <div className="flex min-h-7 items-center gap-1 rounded hover:bg-accent/45">
                      <button
                        type="button"
                        aria-label={
                          collapsedSchematics.has(board.schematic.id)
                            ? `展开 ${board.schematic.name}`
                            : `收起 ${board.schematic.name}`
                        }
                        className="grid size-5 shrink-0 place-items-center rounded hover:bg-accent"
                        onClick={() => toggle(board.schematic!.id, setCollapsedSchematics)}
                      >
                        {collapsedSchematics.has(board.schematic.id) ? (
                          <ChevronRight className="size-3 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="size-3 text-muted-foreground" />
                        )}
                      </button>
                      {onReference && board.schematic.pages[0] ? (
                        <button
                          type="button"
                          title={`引用 ${board.schematic.name}`}
                          aria-label={`引用 ${board.schematic.name}`}
                          className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                          onClick={() => {
                            const first = board.schematic?.pages[0]
                            if (first) {
                              onReference({
                                kind: 'document',
                                boardId: board.id,
                                documentId: first.id,
                                documentType: 'schematic',
                                name: board.schematic?.name || first.name
                              })
                            }
                          }}
                        >
                          <Plus className="size-3" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
                        disabled={Boolean(busyId)}
                        onClick={() => {
                          const first = board.schematic?.pages[0]
                          if (first) onOpen(first.id)
                        }}
                      >
                        <FileText className="size-3.5 shrink-0 text-sky-500" />
                        <span className="min-w-0 flex-1 truncate">{board.schematic.name}</span>
                        {busyId && board.schematic.pages.some((page) => page.id === busyId) ? (
                          <LoaderCircle className="size-3 animate-spin text-muted-foreground" />
                        ) : null}
                      </button>
                    </div>
                    {!collapsedSchematics.has(board.schematic.id) ? (
                      <div role="group" className="ml-4 grid gap-0.5">
                        {board.schematic.pages.map((page) => {
                          const active = currentDocument?.id === page.id
                          return (
                            <div
                              key={page.id}
                              className={cn(
                                'flex min-h-7 items-center rounded hover:bg-accent/55',
                                active && 'bg-accent text-sidebar-foreground'
                              )}
                            >
                              <button
                                type="button"
                                title={`打开原理图图页 ${page.name}`}
                                disabled={Boolean(busyId)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left disabled:opacity-60"
                                onClick={() => onOpen(page.id)}
                              >
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'size-1.5 shrink-0 rounded-full',
                                    active ? 'bg-status-success' : 'bg-muted-foreground/35'
                                  )}
                                />
                                <span className="min-w-0 flex-1 truncate">{page.name}</span>
                                {busyId === page.id ? (
                                  <LoaderCircle className="size-3 animate-spin text-muted-foreground" />
                                ) : null}
                              </button>
                              {onReference ? (
                                <button
                                  type="button"
                                  title={`引用原理图页 ${page.name}`}
                                  aria-label={`引用原理图页 ${page.name}`}
                                  className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                                  onClick={() =>
                                    onReference({
                                      kind: 'document',
                                      boardId: board.id,
                                      documentId: page.id,
                                      documentType: 'schematic',
                                      name: page.name
                                    })
                                  }
                                >
                                  <Plus className="size-3" />
                                </button>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    ) : null}
                  </>
                ) : null}

                {board.pcb ? (
                  <div
                    className={cn(
                      'flex min-h-7 items-center rounded hover:bg-accent/45',
                      currentDocument?.id === board.pcb.id && 'bg-accent text-sidebar-foreground'
                    )}
                  >
                    <button
                      type="button"
                      title={`打开 ${board.pcb.name}`}
                      disabled={Boolean(busyId)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-left disabled:opacity-60"
                      onClick={() => onOpen(board.pcb!.id)}
                    >
                      <Layers3 className="size-3.5 shrink-0 text-status-success" />
                      <span className="min-w-0 flex-1 truncate">{board.pcb.name}</span>
                      {busyId === board.pcb.id ? (
                        <LoaderCircle className="size-3 animate-spin text-muted-foreground" />
                      ) : null}
                    </button>
                    {onReference ? (
                      <button
                        type="button"
                        title={`引用 ${board.pcb.name}`}
                        aria-label={`引用 ${board.pcb.name}`}
                        className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                        onClick={() =>
                          onReference({
                            kind: 'document',
                            boardId: board.id,
                            documentId: board.pcb!.id,
                            documentType: 'pcb',
                            name: board.pcb!.name
                          })
                        }
                      >
                        <Plus className="size-3" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
