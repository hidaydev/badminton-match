import { useDraggable, useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { t } from '@/i18n'

interface SlotGameCardProps {
  id: string
  children: React.ReactNode
}

export default function SlotGameCard({ id, children }: SlotGameCardProps) {
  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({ id })
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id })

  return (
    <div
      ref={setDropRef}
      className={isOver && !isDragging ? 'border border-dashed border-accent/60 rounded-lg' : 'border border-transparent rounded-lg'}
    >
      <div
        ref={setDragRef}
        style={transform ? { transform: CSS.Translate.toString(transform), position: 'relative', zIndex: 50 } : undefined}
        className={`flex items-center gap-1 ${isDragging ? 'opacity-40' : ''}`}
      >
        <span
          {...listeners}
          {...attributes}
          aria-label={t('summary.dragSlot')}
          className="inline-flex min-h-11 min-w-9 items-center justify-center text-fg-dim hover:text-accent cursor-grab active:cursor-grabbing text-base shrink-0 select-none touch-none"
        >
          ⠿
        </span>
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  )
}
