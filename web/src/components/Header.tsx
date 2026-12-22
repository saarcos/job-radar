import { Link } from 'react-router'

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
    <header className="flex h-12 shrink-0 items-center gap-6 border-b-2 border-line bg-scope px-4 text-ink">
      <h1 className="flex shrink-0 items-center gap-2.5 text-[26px] leading-none font-extrabold">
        <Hook />
        Job Radar
      </h1>
      <nav aria-label="Main" className="flex gap-1 self-stretch">
        {/* Not NavLink: for '/', it is the current page only with no posting open. */}
        {Object.entries(PAGES).map(([name, address]) => (
          <Link
            key={name}
            to={address}
            aria-current={name === page ? 'page' : undefined}
            className="flex items-center px-3 py-1 text-ink hover:text-white hover:underline aria-[current]:bg-sheet aria-[current]:font-medium aria-[current]:text-sheet-ink"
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
 * The logo, that of public/favicon.svg without its ground: a J that is a
 * fishhook, hanging on its line. The posting is the bait.
 */
const Hook = () => (
  // One unit of the favicon is one pixel here.
  <svg viewBox="6 0 20 28" aria-hidden="true" className="h-7 w-5">
    <path d="M22 0h2v6h-2z" className="fill-metal" />
    <path
      d="M20 6h6v12a10 10 0 0 1-20 0v-8l6 6v2a4 4 0 0 0 8 0zM12 16l3 4h-3z"
      fill="currentColor"
    />
  </svg>
)
