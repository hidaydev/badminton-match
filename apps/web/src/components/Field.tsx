import { cloneElement, isValidElement, useId } from 'react'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { ErrorText } from './ErrorText'
import Icon from './Icon'

/**
 * One named control with an optional hint and error. The id is generated unless
 * the caller passes one, and the hint and error ids are wired to the control
 * through `aria-describedby`, so both are part of its accessible description.
 * An error also marks the control `aria-invalid`, which is what turns on the
 * invalid border and ring already declared on the shared control class.
 */
export const CONTROL =
  'min-h-11 rounded-xl border border-fg-dim/70 bg-elevated px-3 text-sm text-fg focus-ring disabled:cursor-not-allowed disabled-dim-soft read-only:opacity-60 aria-invalid:border-error aria-invalid:ring-1 aria-invalid:ring-error'

/**
 * The recipe fills its row unless the caller sizes it. Emitting `w-full` anyway
 * would not let a caller win: the compiled sheet puts `.w-full` after `.w-20`,
 * so the wider rule took the court-hours row and the score steppers and
 * stretched them over the whole line (two width utilities have no attribute
 * order to appeal to).
 */
function width(className?: string): string {
  return /(^|\s)!?w-/.test(className ?? '') ? '' : 'w-full'
}

function join(...parts: (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined && part !== '').join(' ')
}

type FieldProps = {
  label: ReactNode
  hint?: ReactNode
  /** Validation message; marks the control invalid and describes it. */
  error?: ReactNode
  /** Id to use for the control; generated when omitted. */
  id?: string
  children: ReactNode
  /** Placement only, for a label that has to grow in a flex or grid row. */
  className?: string
}

type ControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }

export function Field({ label, hint, error, id, children, className }: FieldProps) {
  const generatedId = useId()
  const inheritedId = isValidElement(children) ? (children.props as ControlProps).id : undefined
  const controlId = id ?? inheritedId ?? generatedId
  const hintId = hint !== undefined ? `${controlId}-hint` : undefined
  const errorId = error !== undefined ? `${controlId}-error` : undefined

  let control = children
  if (isValidElement(children)) {
    const current = children.props as ControlProps
    const describedBy = join(current['aria-describedby'], hintId, errorId) || undefined
    control = cloneElement(children as ReactElement<ControlProps>, {
      id: controlId,
      'aria-describedby': describedBy,
      'aria-invalid': error !== undefined ? true : current['aria-invalid'],
    })
  }

  return (
    <div className={join('block text-xs text-fg-dim', className)}>
      <label htmlFor={controlId} className="mb-1 block">{label}</label>
      {control}
      {hint !== undefined && (
        <p id={hintId} className="mt-1 text-xs text-fg-dim">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <ErrorText className="mt-1" id={errorId}>
          {error}
        </ErrorText>
      )}
    </div>
  )
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={join(CONTROL, width(className), className)} />
}

export function SearchInput({
  className,
  containerClassName,
  type = 'search',
  ...props
}: ComponentProps<'input'> & { containerClassName?: string }) {
  return (
    <div className={join('relative', containerClassName)}>
      <Icon
        name="search"
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-dim"
      />
      <Input {...props} type={type} className={join('pl-9', className)} />
    </div>
  )
}

/**
 * The hidden file input behind a button that opens the picker. Nothing is
 * visible, so it has no label of its own: the button that calls `click()` names
 * the action and carries the 44px target.
 */
export function FileInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return <input type="file" {...props} className={join('hidden', className)} />
}

/**
 * WebKit sizes a native select from its own appearance and ignores `min-height`,
 * so the shared control class alone left it 22px tall and below the 44px touch
 * minimum. An explicit height is honoured by every engine.
 */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select {...props} className={join(CONTROL, 'h-11', width(className), className)} />
}
