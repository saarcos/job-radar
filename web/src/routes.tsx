import type { RouteObject } from 'react-router'

import { Facts, NotFound, NothingOpen } from './pages/Facts'
import { ProfileForm } from './pages/facts/ProfileForm'
import { JobDetail, NoJobOpen } from './pages/JobDetail'
import { Jobs } from './pages/Jobs'

// Apart from main.tsx so that the tests can mount the same routes. The open
// posting is inside the list's route: going from one to the next keeps the
// list, and its scroll, in place.
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Jobs,
    children: [
      { index: true, Component: NoJobOpen },
      { path: 'jobs/:id', Component: JobDetail },
    ],
  },
  {
    path: '/resume',
    Component: Facts,
    children: [
      { index: true, Component: NothingOpen },
      { path: 'profile', Component: ProfileForm },
      { path: '*', Component: NotFound },
    ],
  },
]
