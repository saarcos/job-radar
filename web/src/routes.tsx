import type { RouteObject } from 'react-router'

import { Applications } from './pages/Applications'
import { Entrance } from './pages/Entrance'
import { Facts, NotFound, NothingOpen } from './pages/Facts'
import { CertificationForm } from './pages/facts/CertificationForm'
import { EducationForm } from './pages/facts/EducationForm'
import { ExperienceForm } from './pages/facts/ExperienceForm'
import { ProfileForm } from './pages/facts/ProfileForm'
import { ProjectForm } from './pages/facts/ProjectForm'
import { SkillsForm } from './pages/facts/SkillsForm'
import { JobDetail, NoJobOpen } from './pages/JobDetail'
import { Jobs } from './pages/Jobs'
import { ResumeVersion } from './pages/ResumeVersion'
import { Welcome } from './pages/Welcome'

// Apart from main.tsx so that the tests can mount the same routes. The open
// posting is inside the list's route: going from one to the next keeps the
// list, and its scroll, in place. A resume for a posting is not: it takes the
// whole width, next to the posting.
export const routes: RouteObject[] = [
  {
    Component: Entrance,
    children: [
      {
        path: '/',
        Component: Jobs,
        children: [
          { index: true, Component: NoJobOpen },
          { path: 'jobs/:id', Component: JobDetail },
        ],
      },
      { path: '/applications', Component: Applications },
      { path: '/resume-versions/:id', Component: ResumeVersion },
      { path: '/welcome', Component: Welcome },
      {
        path: '/resume',
        Component: Facts,
        children: [
          { index: true, Component: NothingOpen },
          { path: 'profile', Component: ProfileForm },
          { path: 'skills', Component: SkillsForm },
          // The id of an item, or 'new'.
          { path: 'experiences/:id', Component: ExperienceForm },
          { path: 'projects/:id', Component: ProjectForm },
          { path: 'education/:id', Component: EducationForm },
          { path: 'certifications/:id', Component: CertificationForm },
          { path: '*', Component: NotFound },
        ],
      },
    ],
  },
]
