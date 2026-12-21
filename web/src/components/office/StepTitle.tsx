import { useEffect, useRef, useState } from 'react'

type Props = {
  /**
   * Whether it gets the focus when the step opens: the button that led to it
   * is gone, or says something else.
   */
  focused?: boolean
  children: string
}

/** The title of a step, or of a form. */
export function StepTitle({ focused = true, children }: Props) {
  const title = useRef<HTMLHeadingElement>(null)
  // Only when it opens: saving a new item changes its address, and not where the user is.
  const [atFirst] = useState(focused)
  useEffect(() => {
    if (atFirst) title.current?.focus()
  }, [atFirst])
  return (
    <h2
      ref={title}
      tabIndex={-1}
      className="text-2xl font-semibold outline-none relay:text-[44px] relay:leading-none relay:font-extrabold"
    >
      {children}
    </h2>
  )
}
