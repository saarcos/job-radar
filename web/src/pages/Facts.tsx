import { NavLink, Outlet, useMatch } from 'react-router'

import { type Facts as Bundle, messageOf } from '../api/client'
import { useFacts } from '../api/queries'
import { Header } from '../components/Header'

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

function Parts({ facts }: { facts: Bundle }) {
  return (
    <nav aria-label="Resume" className="py-3">
      <Part
        to="/resume/profile"
        title="Profile"
        about={facts.profile?.full_name ?? 'Not filled in yet'}
      />
    </nav>
  )
}

function Part({ to, title, about }: { to: string; title: string; about: string }) {
  return (
    <NavLink to={to} className="block px-5 py-2.5 hover:bg-hover aria-[current]:bg-white">
      <span className="block">{title}</span>
      <span className="block text-sm text-muted">{about}</span>
    </NavLink>
  )
}
