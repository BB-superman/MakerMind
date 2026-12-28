import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  CircuitBoard,
  FileText,
  Layers3,
  LoaderCircle
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { MakerMindDesignBoard, MakerMindDesignDocument } from '@/lib/makermind-design'

export function MakerMindDesignTree({
  boards,
  currentDocument,
  busyId,
  onOpen
}: {
  boards: MakerMindDesignBoard[]
  currentDocument: MakerMindDesignDocument | null
  busyId: string
  onOpen: (uuid: string) => void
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
            <button
              type="button"
              className="flex min-h-7 items-center gap-1.5 rounded px-1 text-left hover:bg-accent/45"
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
                            <button
                              key={page.id}
                              type="button"
                              title={`打开原理图图页 ${page.name}`}
                              disabled={Boolean(busyId)}
                              className={cn(
                                'flex min-h-7 items-center gap-1.5 rounded px-2 text-left hover:bg-accent/55 disabled:opacity-60',
                                active && 'bg-accent text-sidebar-foreground'
                              )}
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
                          )
                        })}
                      </div>
                    ) : null}
                  </>
                ) : null}

                {board.pcb ? (
                  <button
                    type="button"
                    title={`打开 ${board.pcb.name}`}
                    disabled={Boolean(busyId)}
                    className={cn(
                      'flex min-h-7 items-center gap-1.5 rounded px-1 text-left hover:bg-accent/45 disabled:opacity-60',
                      currentDocument?.id === board.pcb.id && 'bg-accent text-sidebar-foreground'
                    )}
                    onClick={() => onOpen(board.pcb!.id)}
                  >
                    <Layers3 className="size-3.5 shrink-0 text-status-success" />
                    <span className="min-w-0 flex-1 truncate">{board.pcb.name}</span>
                    {busyId === board.pcb.id ? (
                      <LoaderCircle className="size-3 animate-spin text-muted-foreground" />
                    ) : null}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
