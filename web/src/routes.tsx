import type { RouteObject } from 'react-router'

import { Jobs } from './pages/Jobs'

// Apart from main.tsx so that the tests can mount the same routes. The open
// posting is inside the list's route: going from one to the next keeps the
// list, and its scroll, in place.
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Jobs,
    children: [{ path: 'jobs/:id', element: null }],
  },
]
