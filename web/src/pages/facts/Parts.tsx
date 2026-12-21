import { useId } from 'react'
import { Link, NavLink } from 'react-router'

import { type Facts, messageOf, putOrder, type Section } from '../../api/client'
import { useSaveFacts } from '../../api/queries'
import { MoveButtons } from '../../components/form/Rows'
import { KEY } from '../../components/office/paper'
import { TO_TITLE } from '../../components/office/SheetForm'
import { Stamp } from '../../components/Stamp'
import { groupSkills, moved } from '../../facts'
import { lacksBullets } from './lines'

type Entry = {
  id: number
  name: string
  about: string | null
  /** It says nothing of what was done there. */
  lacking?: boolean
}

/** The parts of the resume, as the index of a file on paper. */
export function Parts({ facts, ref }: { facts: Facts; ref: React.Ref<HTMLElement> }) {
  const { profile, skills } = facts
  const titles = groupSkills(skills).map(({ category }) => category)
  return (
    <nav
      ref={ref}
      tabIndex={-1}
      aria-label="Parts of your resume"
      className="paper bg-sheet pb-2.5 shadow-[0_3px_0_#9c9d87] outline-none [&_:focus-visible]:-outline-offset-[3px]"
    >
      <Download ready={profile !== null} />
      <section>
        <Title>Profile</Title>
        <Line
          to="/resume/profile"
          part="Profile"
          name={profile?.full_name ?? 'Not filled in yet'}
          about={profile?.headline ?? 'Your name goes first'}
        />
      </section>
      <Entries
        section="experiences"
        title="Experience"
        item="job"
        entries={facts.experiences.map((job) => ({
          id: job.id,
          name: job.company,
          about: job.role,
          lacking: lacksBullets(job),
        }))}
      />
      <Entries
        section="projects"
        title="Projects"
        item="project"
        entries={facts.projects.map((project) => ({
          id: project.id,
          name: project.name,
          about: project.kind,
          lacking: lacksBullets(project),
        }))}
      />
      <Entries
        section="education"
        title="Education"
        item="degree"
        entries={facts.education.map(({ id, degree, institution }) => ({
          id,
          name: degree,
          about: institution,
        }))}
      />
      <section>
        <Title>Skills</Title>
        <Line
          to="/resume/skills"
          part="Skills"
          name={titles.join(', ') || 'Not filled in yet'}
          about={
            skills.length === 0
              ? 'What your resume may claim'
              : `${skills.length} ${skills.length === 1 ? 'skill' : 'skills'}`
          }
        />
      </section>
      <Entries
        section="certifications"
        title="Certifications"
        item="certification"
        entries={facts.certifications.map(({ id, name, issuer }) => ({ id, name, about: issuer }))}
      />
    </nav>
  )
}

/** The way to print it, always in sight. Without a profile there is no name to print. */
function Download({ ready }: { ready: boolean }) {
  const why = useId()
  return (
    <div className="paper sticky top-0 z-2 flex items-center gap-3.5 border-b-2 border-sheet-ink bg-[#b4b59c] px-4 py-3">
      {ready ? (
        <a
          href="/api/resume-versions/base.pdf"
          download
          className={`${KEY} min-h-10 shrink-0 px-[18px] pb-0.5 hover:bg-[#8d9685]`}
        >
          Download PDF
        </a>
      ) : (
        <span
          role="link"
          aria-disabled="true"
          aria-describedby={why}
          className="inline-flex min-h-10 shrink-0 items-center border-2 border-dashed border-[#6d7060] px-[18px] pb-0.5 font-bold text-[#3f4237]"
        >
          Download PDF
        </span>
      )}
      <p id={why} className="text-[13px] leading-[1.35]">
        {ready ? 'It prints what is saved.' : 'Nothing to print yet. It starts with your name.'}
      </p>
    </div>
  )
}

const Title = ({ children, action }: { children: string; action?: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 px-4 pt-[11px] pb-[3px]">
    <h2 className="text-[22px]">{children}</h2>
    {action}
  </div>
)

// As tall as its line, and hatched when it leads nowhere.
const ARROW =
  'w-11 border-l border-[#a5a68d] text-[17px] font-bold text-sheet-ink not-aria-disabled:hover:bg-[#a5a68d] aria-disabled:cursor-default aria-disabled:bg-[repeating-linear-gradient(135deg,transparent_0_5px,#b4b59c_5px_7px)] aria-disabled:font-normal aria-disabled:text-[#3f4237]'

type EntriesProps = {
  section: Section
  title: string
  /** What one of them is called: 'job'. */
  item: string
  entries: Entry[]
}

/** A section with several items, each with its own form. */
function Entries({ section, title, item, entries }: EntriesProps) {
  const { mutate, isPending, error } = useSaveFacts((ids: number[]) => putOrder(section, ids))

  function move(from: number, to: number) {
    // The order is made from this list, so it waits for the last one to be in it.
    if (isPending) return
    const ids = entries.map(({ id }) => id)
    mutate(moved(ids, from, to))
  }

  return (
    <section>
      <Title
        action={
          <Link
            to={`/resume/${section}/new`}
            state={TO_TITLE}
            className="py-[5px] text-[13px] font-bold underline underline-offset-[3px]"
          >
            Add a {item}
          </Link>
        }
      >
        {title}
      </Title>
      {entries.length === 0 && (
        <p className="px-4 pt-px pb-[5px] text-[13px] text-[#3c3f34]">None yet</p>
      )}
      <ol>
        {entries.map(({ id, name, about, lacking }, index) => (
          <li key={id} className={index > 0 ? 'border-t border-[#a5a68d]' : ''}>
            <Line to={`/resume/${section}/${id}`} name={name} about={about} lacking={lacking}>
              {entries.length > 1 && (
                <MoveButtons
                  name={name}
                  index={index}
                  count={entries.length}
                  onMove={(to) => move(index, to)}
                  look={ARROW}
                />
              )}
            </Line>
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="px-4 pt-1 font-bold text-danger before:content-['!_']">
          Not moved. {messageOf(error)}
        </p>
      )}
    </section>
  )
}

type LineProps = Omit<Entry, 'id'> & {
  to: string
  /** The part it opens, when its name does not say it: for who only hears the link. */
  part?: string
  /** What else can be done with it. */
  children?: React.ReactNode
}

/** A line of the index: the one of the form that is open is marked. */
const Line = ({ to, part, name, about, lacking = false, children }: LineProps) => (
  <div className="group flex items-stretch border-l-8 border-transparent has-aria-[current]:border-sheet-ink has-aria-[current]:bg-[#e6e6d5]">
    <NavLink
      to={to}
      className="flex min-h-[46px] min-w-0 flex-1 items-center gap-2 px-2 pt-[5px] pb-1.5 not-aria-[current]:hover:bg-[#b4b59c]"
    >
      <span className="min-w-0 flex-1">
        {part && <span className="sr-only">{part}: </span>}
        <span className="block truncate font-bold underline-offset-4 group-has-aria-[current]:underline group-has-aria-[current]:decoration-2">
          {name}
        </span>
        <span className="block truncate text-[13px] leading-[1.35] text-[#3c3f34]">{about}</span>
        {lacking && (
          <span className="block text-[13px] leading-[1.35] font-bold">No bullets yet</span>
        )}
      </span>
      {lacking && (
        <Stamp name="review" className="-mr-0.5 w-28 shrink-0 -rotate-4 bg-[#68460f]" />
      )}
    </NavLink>
    {children}
  </div>
)
