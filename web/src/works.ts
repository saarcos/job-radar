import { useEffect, useState } from 'react'

import { useReducedMotion } from './motion'

type Works = {
  /** How much of the duct is installed, in percent. */
  installed: number
  ms: number
}

/** How the duct of Postings goes, over and over, and for how long: it is never finished. */
const WORKS: readonly [Works, ...Works[]] = [
  { installed: 82, ms: 8000 },
  { installed: 86, ms: 2000 },
  { installed: 91, ms: 2000 },
  { installed: 95, ms: 2000 },
  { installed: 98, ms: 2000 },
  { installed: 99, ms: 5000 },
]

/** How much of the duct is installed now, in percent. With less motion, it stays at the first. */
export function useWorks(): number {
  const still = useReducedMotion()
  const [at, setAt] = useState(0)
  const now = (still ? undefined : WORKS[at]) ?? WORKS[0]

  useEffect(() => {
    if (still) return
    const timer = setTimeout(() => setAt((at + 1) % WORKS.length), now.ms)
    return () => clearTimeout(timer)
  }, [still, at, now])

  return now.installed
}
