import type { RouteObject } from 'react-router'

import { Jobs } from './pages/Jobs'

// Apart from main.tsx so that the tests can mount the same routes.
export const routes: RouteObject[] = [{ path: '/', Component: Jobs }]
