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
        <Hook />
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

/**
 * The logo of the relay, that of public/favicon.svg without its ground: a J that
 * is a fishhook, hanging on its line. The posting is the bait.
 */
const Hook = () => (
  // One unit of the favicon is one pixel here.
  <svg viewBox="6 0 20 28" aria-hidden="true" className="hidden h-7 w-5 relay:block">
    <path d="M22 0h2v6h-2z" className="fill-metal" />
    <path
      d="M20 6h6v12a10 10 0 0 1-20 0v-8l6 6v2a4 4 0 0 0 8 0zM12 16l3 4h-3z"
      fill="currentColor"
    />
  </svg>
)
