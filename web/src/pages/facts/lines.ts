import type { Facts } from '../../api/client'
import { isEmpty } from '../../facts'
import { capital, inWords } from '../../format'

/** In figures from 11 on: in words, they would not fit in the glass. */
const amount = (count: number) =>
  count === 0 ? 'no' : count > 10 ? String(count) : inWords(count)

type WithBullets = Facts['experiences'][number] | Facts['projects'][number]

/** Whether the resume would say nothing about it but its name. */
export const lacksBullets = ({ bullets }: WithBullets) => bullets.length === 0

/** 'Three jobs, one with no bullets.' */
function count(items: WithBullets[], name: string): string {
  const lacking = items.filter(lacksBullets).length
  const all = capital(`${amount(items.length)} ${name}${items.length === 1 ? '' : 's'}`)
  if (lacking === 0) return `${all}.`
  return `${all}, ${items.length === 1 ? '' : `${amount(lacking)} `}with no bullets.`
}

/** What the terminal says with nothing open, and where it sends the user. */
export function inventory(facts: Facts) {
  if (isEmpty(facts)) {
    return {
      says: "Nothing here yet. I can't help with nothing.",
      next: {
        link: 'Start with your resume',
        to: '/welcome',
        rest: '. A PDF, your own words, or 6 forms.',
      },
    }
  }
  const { profile, experiences, projects, certifications } = facts
  // With both, the joke does not fit in the glass.
  const crowded = experiences.some(lacksBullets) && projects.some(lacksBullets)
  const optional = crowded ? '' : " Optional. The evaluator doesn't miss what it never saw."
  const certified =
    certifications.length === 0 ? `none.${optional}` : `${amount(certifications.length)}.`
  return {
    says: `${count(experiences, 'job')} ${count(projects, 'project')} Certifications: ${certified}`,
    next: profile
      ? {
          link: 'Start with Skills',
          to: '/resume/skills',
          rest: '. Anything listed there is something your resume may claim.',
        }
      : {
          link: 'Start with your name',
          to: '/resume/profile',
          rest: '. Without it, there is nothing to print.',
        },
  }
}
