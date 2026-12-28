import { MessageSquareText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Centered empty state for MakerMind chat groups, including panes created by Split Right/Down. */
export function MakerMindEmptyPane({
  canClose,
  onClose
}: {
  canClose: boolean
  onClose: () => void
}): React.JSX.Element {
  return (
    <div
      data-maker-mind-empty-pane=""
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-muted-foreground"
    >
      {canClose ? (
        <Button
          type="button"
          variant="ghost-muted-inset"
          size="icon-xs"
          className="absolute right-2 top-2"
          title="关闭拆分窗格"
          aria-label="关闭拆分窗格"
          onClick={(event) => {
            event.stopPropagation()
            onClose()
          }}
        >
          <X className="size-3" />
        </Button>
      ) : null}
      <MessageSquareText className="size-8" strokeWidth={1.5} />
      <div className="text-sm font-medium text-foreground">还没有对话</div>
      <p className="max-w-sm text-xs leading-relaxed">
        打开嘉立创工程后，可在这里围绕当前原理图和 PCB 与 AI 对话。
      </p>
    </div>
  )
}
