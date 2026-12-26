import type { Issue, Language } from '../../api/client'
import type { Review } from '../../resume'
import { benefitOfTheDoubt, confession } from './lines'

/** How the screen calls each severity. */
export const TITLES: Record<Issue['severity'], string> = {
  blocking: 'It says what your facts do not',
  warning: 'Worth a look',
}

/** The id of a field in the page. An original may have spaces, and an id may not. */
const idOf = (field: string) => `field-${encodeURIComponent(field)}`

/** A link to a field of the resume: it takes the focus there. */
export const ToField = ({ field, children }: { field: string; children: string }) => (
  <a
    href={`#${idOf(field)}`}
    onClick={(event) => {
      // The address stays: the browser would add it to the history.
      event.preventDefault()
      goTo(field)
    }}
    className="font-bold underline underline-offset-[3px]"
  >
    {children}
  </a>
)

function goTo(field: string) {
  const place = document.getElementById(idOf(field))
  // One that is only read has its box disabled, and cannot take the focus.
  const box = place?.querySelector<HTMLElement>(':is(input, textarea):enabled') ?? place
  box?.scrollIntoView({ block: 'center' })
  box?.focus({ preventScroll: true })
}

/** What there is in a field, with a bar on its side if it says what the facts do not. */
export const Marked = ({
  field,
  review,
  children,
}: {
  field: string
  review?: Review
  children: React.ReactNode
}) => {
  const blocked = review?.issues.get(field)?.some(({ severity }) => severity === 'blocking')
  return (
    <div
      id={idOf(field)}
      tabIndex={-1}
      className={
        blocked
          ? "relative before:absolute before:inset-y-0 before:-left-[17px] before:w-[9px] before:bg-[#6f2a3d] before:content-[''] [&_:is(input,textarea)]:border-4 [&_:is(input,textarea)]:border-[#6f2a3d] [&_:is(input,textarea)]:px-[7px] [&_:is(input,textarea)]:py-[5px]"
          : undefined
      }
    >
      {children}
    </div>
  )
}

/** A line of what changed since the version before. */
export const Change = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-[3px] text-[13px] text-[#3c3f34]">{children}</p>
)

type NotesProps = {
  /** As the validator names it: 'headline', 'exp:12', 'translation:' and the original... */
  field: string
  /** The field as it starts a sentence: 'Line 3', 'The summary'. */
  where: string
  review: Review
}

/** What the validator found in a field, and how it changed since the version before. */
function Notes({ field, where, review: { issues, changes, edited } }: NotesProps) {
  const found = issues.get(field) ?? []
  const blocking = found.filter(({ severity }) => severity === 'blocking')
  const warnings = found.filter(({ severity }) => severity === 'warning')
  const before = changes?.before.get(field)
  return (
    <>
      {blocking.length > 0 && (
        <div className="mt-[9px] space-y-[7px] bg-[#10160f] px-4 pt-2.5 pb-3 font-screen text-[22px] leading-[23px] text-[#cfe8c6] [font-stretch:normal]">
          <p className="mb-0 text-2xl leading-[23px] text-[#eeb3c0]">{TITLES.blocking}</p>
          {blocking.map(({ message }) => (
            <p key={message}>{message}</p>
          ))}
          <p>{confession(where, blocking, edited)}</p>
        </div>
      )}
      {warnings.length > 0 && <Doubts field={field} warnings={warnings} />}
      {changes?.added.has(field) && <Change>New since the previous version</Change>}
      {before !== undefined && <Change>Before: {before}</Change>}
    </>
  )
}

/** What is worth a look, on a slip of paper. */
export const Doubts = ({ field, warnings }: { field: string; warnings: Issue[] }) => (
  <div className="mt-[7px] space-y-1 border-2 border-dashed border-[#55584a] bg-[#e6e6d5] px-3.5 pt-[9px] pb-2.5 text-sm text-sheet-ink">
    <p className="font-bold">{TITLES.warning}</p>
    {warnings.map(({ code, message, found }) => (
      <div key={message}>
        <p>{message}</p>
        {code === 'tech_not_in_job' && found && (
          <p className="mt-1 text-[#3c3f34]">
            {benefitOfTheDoubt(found, field.startsWith('proj:') ? 'project' : 'job')}
          </p>
        )}
      </div>
    ))}
  </div>
)

type BelowProps = NotesProps & {
  /** What the user wrote, which it comes from. */
  original?: string | null
  /** Whether the user added it to this version by hand. */
  added?: boolean
}

/** What to say below a text of the resume: the user's own, and its notes. Nothing if neither. */
export function below({ original, added = false, ...about }: BelowProps) {
  const { field, review } = about
  const { issues, changes, language } = review
  if (
    !original &&
    !added &&
    !issues.has(field) &&
    !changes?.added.has(field) &&
    !changes?.before.has(field)
  ) {
    return undefined
  }
  return (
    <>
      {added && (
        <p className="mt-1.5 text-[13.5px] leading-[1.45] text-[#33362b]">
          <span className="font-bold text-sheet-ink">Added by you.</span> It is in this version only,
          not in your resume.
        </p>
      )}
      {/* What the user added is in the language of the resume. */}
      {original && <Original language={added ? undefined : language}>{original}</Original>}
      <Notes {...about} />
    </>
  )
}

const Original = ({ language, children }: { language: Language | undefined; children: string }) => (
  <p className="mt-1.5 text-[13.5px] leading-[1.45] text-[#33362b]">
    <span className="font-bold text-sheet-ink">Original:</span> <span lang={language}>{children}</span>
  </p>
)
