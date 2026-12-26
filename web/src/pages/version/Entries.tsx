import { MoveButtons } from '../../components/form/Rows'
import { OUTLINED } from '../../components/office/paper'
import { moved } from '../../facts'
import { ENTRY, type Kind, type Review } from '../../resume'
import { type DraftEntry, entryOf } from './draft'
import { Entry, type Owner } from './Entry'
import { Change } from './Notes'

type Props = {
  kind: Kind
  /** Where they are in what is sent: errors are found by it. */
  name: 'experiences' | 'projects'
  /** The jobs or the projects of the facts. */
  owners: Owner[]
  /** The ones the resume prints, in their order. */
  entries: DraftEntry[]
  /** The ones left out since the last save, as they were. */
  taken: DraftEntry[]
  onChange: (entries: DraftEntry[], taken?: DraftEntry[]) => void
  review: Review
  /** What the resume says as it is stored, by the source_id of each bullet. */
  stored: ReadonlyMap<string, string>
}

const BUTTON = `${OUTLINED} min-h-[34px] shrink-0 px-3 pb-px`

/**
 * The jobs or the projects of a resume, which the user orders and leaves out,
 * and those that it does not print.
 */
export function Entries({
  kind,
  name,
  owners,
  entries,
  taken,
  onChange,
  review,
  stored,
}: Props) {
  const byId = new Map(owners.map((owner) => [owner.id, owner]))
  const chosen = new Set(entries.map(({ id }) => id))
  const left = owners.filter(({ id }) => !chosen.has(id))

  return (
    <>
      {entries.map((entry, index) => {
        const owner = byId.get(entry.id)
        if (!owner) return null
        return (
          <Entry
            key={entry.id}
            owner={owner}
            kind={kind}
            name={`${name}.${index}`}
            rows={entry.bullets}
            onChange={(bullets) => onChange(entries.with(index, { ...entry, bullets }))}
            review={review}
            stored={stored}
            about={
              review.changes?.added.has(`${ENTRY[kind]}:${entry.id}`) && (
                <Change>New since the previous version</Change>
              )
            }
            buttons={
              <>
                {entries.length > 1 && (
                  <MoveButtons
                    name={nameOf(owner)}
                    index={index}
                    count={entries.length}
                    onMove={(to) => onChange(moved(entries, index, to))}
                  />
                )}
                <button
                  type="button"
                  aria-label={`Leave out ${nameOf(owner)}`}
                  onClick={() => onChange(entries.toSpliced(index, 1), [...taken, entry])}
                  className={`${BUTTON} mt-1`}
                >
                  Leave out
                </button>
              </>
            }
          />
        )
      })}
      {left.length > 0 && (
        <div className="mt-6 border-2 border-dashed border-[#6d7060] px-3.5 pt-[11px] pb-[13px]">
          <p className="font-bold">Left out</p>
          <ul aria-label={kind === 'exp' ? 'Jobs left out' : 'Projects left out'}>
            {left.map((owner) => (
              <li key={owner.id} className="mt-2 flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-bold">{owner.title}</span>
                    {owner.role && <span className="ml-3.5">{owner.role}</span>}
                  </p>
                  <p className="text-[13px] text-[#3c3f34]">
                    {`${owner.bullets.length} ${owner.bullets.length === 1 ? 'bullet' : 'bullets'}`}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Add: ${nameOf(owner)}`}
                  onClick={() =>
                    onChange(
                      [...entries, taken.find(({ id }) => id === owner.id) ?? entryOf(kind, owner)],
                      taken.filter(({ id }) => id !== owner.id),
                    )
                  }
                  className={BUTTON}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/** Two jobs may be in the same company. */
const nameOf = ({ title, role }: Owner) => (role ? `${title}, ${role}` : title)
