import { useEffect, useRef } from 'react'

/**
 * The title of a step. It gets the focus when the step opens: the button that
 * led to it is gone, or says something else.
 */
export function StepTitle({ children }: { children: string }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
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
