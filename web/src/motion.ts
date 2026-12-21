import { useSyncExternalStore } from 'react'

/** Whoever asks the system for less motion: loops stop, and nothing falls or types. */
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/** Whether less motion is asked for now: for what is decided once, as a click. */
export const stillNow = () => matchMedia(REDUCED_MOTION).matches

/** Whether less motion is asked for, kept up to date. */
export const useReducedMotion = () =>
  useSyncExternalStore((onChange) => {
    const query = matchMedia(REDUCED_MOTION)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, stillNow)
