import { useId } from 'react'

import { SHEET } from '../../components/office/paper'

/** A part of a resume, on a sheet of its own. */
export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className={`${SHEET} mt-[15px]`}>
      <h3 id={heading} className="text-[32px]">
        {title}
      </h3>
      {children}
    </section>
  )
}
