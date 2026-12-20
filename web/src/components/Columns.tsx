import { NoReply } from './NoReply'
import { Rejection } from './Rejection'

/** The three columns of the relay, the same for the scene and for what is over it. */
export const COLUMNS =
  'mx-auto grid w-full max-w-[1920px] grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] gap-4 px-4'

/** Dim, as its track goes up over the scene, until the column is in use. */
const SCROLLS =
  'overflow-y-auto overscroll-contain [scrollbar-color:var(--color-line)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin] focus-within:[scrollbar-color:var(--color-metal)_transparent] hover:[scrollbar-color:var(--color-metal)_transparent]'

type Props = {
  /** What is on the sheet in the middle: a posting, or a form. */
  children: React.ReactNode
  /** What goes with it, at its side, above what is always there. */
  side?: React.ReactNode
  /** Whether it is on its way: until then the side is empty, or it would jump. */
  loading?: boolean
}

/**
 * The columns next to the list. Each one scrolls by itself, and starts below
 * the window of the evaluator: what is read goes up over the scene.
 */
export function Columns({ children, side, loading = false }: Props) {
  return (
    <>
      <main
        // To scroll it with the keyboard.
        tabIndex={0}
        aria-label="Open posting"
        // What sticks to its top goes over the space left for the scene.
        className={`[--scroll-pad:304px] pt-(--scroll-pad) focus-visible:-outline-offset-2 ${SCROLLS}`}
      >
        {/* Some descriptions have addresses wider than the sheet. */}
        <div className="paper min-h-full bg-sheet wrap-break-word">{children}</div>
      </main>
      <aside aria-label="Your side" className={`pt-[326px] ${SCROLLS}`}>
        {!loading && (
          <div className="carpet flex flex-col gap-2.5">
            {side}
            <Rejection />
            <NoReply />
          </div>
        )}
      </aside>
    </>
  )
}

/** A sheet of the side. */
export function SideSheet({ className = '', ...section }: React.ComponentProps<'section'>) {
  return <section className={`paper bg-pane px-3.5 pt-2.5 pb-3.5 ${className}`} {...section} />
}
