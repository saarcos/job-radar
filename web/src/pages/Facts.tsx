import { Link, NavLink, Outlet, useMatch } from 'react-router'

import { type Facts as Bundle, messageOf, putOrder, type Section } from '../api/client'
import { useFacts, useSaveFacts } from '../api/queries'
import { MoveButtons } from '../components/form/Rows'
import { Header } from '../components/Header'
import { groupSkills, moved } from '../facts'

/**
 * The parts of the resume on the left and the one being edited on the right.
 * On a narrow window, one at a time.
 */
export function Facts() {
  const { data: facts, error } = useFacts()
  const open = useMatch('/resume') === null

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Resume" />
      {facts ? (
        <div className="flex min-h-0 flex-1">
          <section
            className={`w-full overflow-y-auto bg-pane md:block md:w-104 md:shrink-0 ${open ? 'hidden' : ''}`}
          >
            {/* Without a profile there is no name to print. It prints what is saved. */}
            {facts.profile && (
              <a
                href="/api/resume-versions/base.pdf"
                download
                className="mx-5 mt-3 inline-block rounded border border-muted/50 px-3 py-1.5 text-sm font-medium hover:bg-hover"
              >
                Download PDF
              </a>
            )}
            <Parts facts={facts} />
          </section>
          <main className={`min-w-0 flex-1 md:block ${open ? '' : 'hidden'}`}>
            <Outlet context={facts} />
          </main>
        </div>
      ) : (
        <p
          role={error ? 'alert' : undefined}
          className={`p-8 ${error ? 'text-danger' : 'text-muted'}`}
        >
          {error ? messageOf(error) : 'Loading'}
        </p>
      )}
    </div>
  )
}

export const NothingOpen = () => <p className="p-8 text-muted">Choose what to edit.</p>

export const NotFound = () => <p className="p-8 text-muted">Not found</p>

type Entry = { id: number; name: string; about: string | null }

function Parts({ facts }: { facts: Bundle }) {
  const titles = groupSkills(facts.skills).map(({ category }) => category)
  return (
    <nav aria-label="Resume" className="space-y-4 py-3">
      <Part
        to="/resume/profile"
        title="Profile"
        about={facts.profile?.full_name ?? 'Not filled in yet'}
      />
      <Entries
        section="experiences"
        title="Experience"
        item="job"
        entries={facts.experiences.map(({ id, company, role }) => ({
          id,
          name: company,
          about: role,
        }))}
      />
      <Entries
        section="projects"
        title="Projects"
        item="project"
        entries={facts.projects.map(({ id, name, kind }) => ({ id, name, about: kind }))}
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
      <Part to="/resume/skills" title="Skills" about={titles.join(', ') || 'Not filled in yet'} />
      <Entries
        section="certifications"
        title="Certifications"
        item="certification"
        entries={facts.certifications.map(({ id, name, issuer }) => ({ id, name, about: issuer }))}
      />
    </nav>
  )
}

/** A section with several items, each with its own form. */
function Entries({
  section,
  title,
  item,
  entries,
}: {
  section: Section
  title: string
  item: string
  entries: Entry[]
}) {
  const { mutate, isPending, error } = useSaveFacts((ids: number[]) => putOrder(section, ids))

  function move(from: number, to: number) {
    // The order is made from this list, so it waits for the last one to be in it.
    if (isPending) return
    const ids = entries.map(({ id }) => id)
    mutate(moved(ids, from, to))
  }

  return (
    <section>
      <div className="flex items-baseline justify-between px-5 pb-1">
        <h2 className="text-sm font-semibold text-muted">{title}</h2>
        <Link to={`/resume/${section}/new`} className="text-sm font-medium text-scope underline">
          Add a {item}
        </Link>
      </div>
      <ol>
        {entries.map(({ id, name, about }, index) => (
          <li key={id} className="flex items-center has-aria-[current]:bg-white">
            <div className="min-w-0 flex-1">
              <Part to={`/resume/${section}/${id}`} title={name} about={about} />
            </div>
            {entries.length > 1 && (
              <div className="pr-3">
                <MoveButtons
                  name={name}
                  index={index}
                  count={entries.length}
                  onMove={(to) => move(index, to)}
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="px-5 pt-1 text-sm text-danger">
          Not moved. {messageOf(error)}
        </p>
      )}
    </section>
  )
}

function Part({ to, title, about }: { to: string; title: string; about: string | null }) {
  return (
    <NavLink to={to} className="block px-5 py-2.5 hover:bg-hover aria-[current]:bg-white">
      <span className="block">{title}</span>
      <span className="block text-sm text-muted">{about}</span>
    </NavLink>
  )
}
