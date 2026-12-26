import { useState } from 'react'

/** What to say when the browser refuses, or has no clipboard: it needs https or this computer. */
export const NOT_COPIED =
  'Your browser did not let me copy it. Select the text and copy it yourself.'

/** Copies a text, and says how it went until the text changes. */
export function useCopy(text: string) {
  const [last, setLast] = useState<{ text: string; done: boolean } | null>(null)
  const now = last?.text === text ? last : null

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setLast({ text, done: true })
    } catch {
      setLast({ text, done: false })
    }
  }

  return { copy, copied: now?.done === true, failed: now?.done === false }
}
