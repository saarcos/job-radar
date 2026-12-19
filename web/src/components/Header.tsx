import { Link } from 'react-router'

import { Radar } from './Radar'

const PAGES = {
  Postings: '/',
  Applications: '/applications',
  Resume: '/resume',
  Investment: '/investment',
}

type Props = {
  page: keyof typeof PAGES
  /** Whether a sync is running. */
  sweeping?: boolean
  /** The controls of the page. */
  children?: React.ReactNode
}

export function Header({ page, sweeping = false, children }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-scope px-5 py-3 text-white">
      <h1 className="flex items-center gap-2.5 text-lg font-semibold">
        <Radar sweeping={sweeping} />
        Job Radar
      </h1>
      <nav aria-label="Main" className="flex gap-4">
        {/* Not NavLink: for '/', it is the current page only with no posting open. */}
        {Object.entries(PAGES).map(([name, address]) => (
          <Link
            key={name}
            to={address}
            aria-current={name === page ? 'page' : undefined}
            className="border-b-2 border-transparent py-1 text-white/75 hover:text-white aria-[current]:border-white aria-[current]:font-medium aria-[current]:text-white"
          >
            {name}
          </Link>
        ))}
      </nav>
      {children}
    </header>
  )
}
