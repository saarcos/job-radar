import { useEffect, useId, useRef } from 'react'

import { KEY, OUTLINED } from './paper'

/** Someone leaving with something unsaved: what they would lose, and their two ways on. */
export type Leaving = { about: string; leave: () => void; stay: () => void }

type Props = Leaving & {
  /** Where it lies. */
  className: string
}

/**
 * Whoever leaves with something unsaved is asked first, on a sheet over the
 * others. It takes the focus, and gives it back.
 */
export function LeaveSheet({ about, leave, stay, className }: Props) {
  const id = useId()
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const before = document.activeElement
    keep.current?.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-about`}
      onKeyDown={(event) => event.key === 'Escape' && stay()}
      className={`paper border-[3px] border-sheet-ink bg-[#b4b59c] px-5 pt-4 pb-[18px] shadow-[0_0_0_3px_#b4b59c] ${className}`}
    >
      <h2 id={`${id}-title`} className="text-[28px]">
        Your changes are not saved
      </h2>
      <p id={`${id}-about`} className="mt-1.5">
        {about}
      </p>
      <div className="mt-3.5 flex justify-end gap-3">
        <button
          type="button"
          onClick={leave}
          className={`${OUTLINED} min-h-10 px-[18px] pb-0.5`}
        >
          Leave without saving
        </button>
        <button
          ref={keep}
          type="button"
          onClick={stay}
          className={`${KEY} min-h-10 px-[18px] pb-0.5`}
        >
          Keep editing
        </button>
      </div>
    </div>
  )
}
