import { CircuitBoard, FileText, Layers3, Network, X } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'
import {
  clearMakerMindReferences,
  makerMindReferenceLabel,
  removeMakerMindReference,
  useMakerMindChatReferences,
  type MakerMindChatReference
} from '@/lib/makermind-chat-references'

function ReferenceIcon({ reference }: { reference: MakerMindChatReference }): React.JSX.Element {
  if (reference.kind === 'net') return <Network className="size-3 shrink-0" aria-hidden />
  if (reference.kind === 'component' && reference.documentType === 'pcb') {
    return <Layers3 className="size-3 shrink-0" aria-hidden />
  }
  if (reference.kind === 'component' || reference.kind === 'document') {
    return <FileText className="size-3 shrink-0" aria-hidden />
  }
  return <CircuitBoard className="size-3 shrink-0" aria-hidden />
}

export function MakerMindReferenceBar({
  scopeKey
}: {
  scopeKey: string
}): React.JSX.Element | null {
  const references = useMakerMindChatReferences(scopeKey)
  if (!isMakerMindDesktop() || references.length === 0) return null
  return (
    <div
      data-maker-mind-reference-bar=""
      className="mb-1.5 flex w-full flex-wrap items-center gap-1.5 px-1 pt-0.5"
      aria-label="聊天工程引用"
    >
      {references.map((reference) => {
        const invalid = reference.valid === false
        return (
          <span
            key={reference.key}
            title={invalid ? reference.invalidReason : makerMindReferenceLabel(reference)}
            className={cn(
              'inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs',
              invalid
                ? 'border-destructive/45 bg-destructive/10 text-destructive'
                : 'border-border bg-muted/45 text-foreground'
            )}
          >
            <ReferenceIcon reference={reference} />
            <span className="max-w-52 truncate">
              {invalid
                ? `${makerMindReferenceLabel(reference)} · 已失效`
                : makerMindReferenceLabel(reference)}
            </span>
            <button
              type="button"
              aria-label={`移除引用 ${makerMindReferenceLabel(reference)}`}
              title="移除引用"
              className="grid size-4 shrink-0 place-items-center rounded hover:bg-accent"
              onClick={() => removeMakerMindReference(scopeKey, reference.key)}
            >
              <X className="size-2.5" />
            </button>
          </span>
        )
      })}
      {references.length > 0 ? (
        <button
          type="button"
          className="rounded px-1 py-0.5 text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => clearMakerMindReferences(scopeKey)}
        >
          清空引用
        </button>
      ) : null}
    </div>
  )
}
