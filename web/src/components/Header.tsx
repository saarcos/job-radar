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
  /** The controls of the page. */
  children?: React.ReactNode
}

export function Header({ page, children }: Props) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-scope px-5 py-3 text-white relay:h-12 relay:shrink-0 relay:flex-nowrap relay:gap-6 relay:border-b-2 relay:border-line relay:px-4 relay:py-0 relay:text-ink">
      <h1 className="flex items-center gap-2.5 text-lg font-semibold relay:shrink-0 relay:text-[26px] relay:leading-none relay:font-extrabold">
        <Radar />
        <Pawn />
        Job Radar
      </h1>
      <nav aria-label="Main" className="flex gap-4 relay:gap-1 relay:self-stretch">
        {/* Not NavLink: for '/', it is the current page only with no posting open. */}
        {Object.entries(PAGES).map(([name, address]) => (
          <Link
            key={name}
            to={address}
            aria-current={name === page ? 'page' : undefined}
            className="border-b-2 border-transparent py-1 text-white/75 hover:text-white aria-[current]:border-white aria-[current]:font-medium aria-[current]:text-white relay:flex relay:items-center relay:border-0 relay:px-3 relay:text-ink relay:hover:underline relay:aria-[current]:bg-sheet relay:aria-[current]:text-sheet-ink"
          >
            {name}
          </Link>
        ))}
      </nav>
      {children}
    </header>
  )
}

/** The logo of the relay: what the user is in it. */
const Pawn = () => (
  <svg
    viewBox="0 0 12 16"
    aria-hidden="true"
    fill="currentColor"
    shapeRendering="crispEdges"
    className="hidden h-6 w-[18px] relay:block"
  >
    <path d="M4 0h4v1h-4zM3 1h6v1h-6zM3 2h6v1h-6zM3 3h6v1h-6zM4 4h4v1h-4zM3 5h6v1h-6zM4 6h4v1h-4zM4 7h4v1h-4zM4 8h4v1h-4zM4 9h4v1h-4zM3 10h6v1h-6zM2 11h8v1h-8zM2 12h8v1h-8zM1 13h10v1h-10zM0 14h12v1h-12zM0 15h12v1h-12z" />
  </svg>
)
