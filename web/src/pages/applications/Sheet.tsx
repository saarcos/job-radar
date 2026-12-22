import { Link } from 'react-router'

import type { ApplicationStatus, ApplicationSummary } from '../../api/client'
import { Stamp } from '../../components/Stamp'
import { day, daysSince, wear } from '../../format'
import { OUTCOMES } from '../../outcomes'
import styles from '../Applications.module.css'
import { SECONDS } from './lines'

/** The stamp of each status. Here they do say how the application is going. */
const STAMPS: Record<
  ApplicationStatus,
  { name: React.ComponentProps<typeof Stamp>['name']; ink: string; width: number }
> = {
  applied: { name: 'applied', ink: 'bg-[#4a3005]', width: 136 },
  screening: { name: 'screening', ink: 'bg-stamp', width: 160 },
  interview: { name: 'interview', ink: 'bg-stamp', width: 160 },
  offer: { name: 'offer', ink: 'bg-stamp', width: 122 },
  rejected: { name: 'rejected', ink: 'bg-rejected', width: 150 },
  ghosted: { name: 'ghosted', ink: 'bg-[#5a182b]', width: 152 },
}

/** How the sheets lie on each other, and how each stamp fell, over and over. */
const LAID = [
  { '--shift': '0px', '--tilt': '-0.25deg', '--stain': '0%', stamp: '-5deg' },
  { '--shift': '7px', '--tilt': '0.2deg', '--stain': '70%', stamp: '3deg' },
  { '--shift': '2px', '--tilt': '-0.1deg', '--stain': '25%', stamp: '-3deg' },
  { '--shift': '10px', '--tilt': '0.3deg', '--stain': '100%', stamp: '6deg' },
  { '--shift': '4px', '--tilt': '-0.35deg', '--stain': '50%', stamp: '-7deg' },
] as const

type Props = {
  application: ApplicationSummary
  /** Its place in the pile, from the top. */
  at: number
  last: boolean
  now: number
}

/** An application on paper, which wears out for as long as nobody replies. */
export function Sheet({ application, at, last, now }: Props) {
  const { job_posting_id, title, company, is_open, status, applied_at } = application
  const resume = application.resume_version_id
  const answered = OUTCOMES[status] === 'Answered'
  const days = daysSince(applied_at, now)
  const worn = answered ? 0 : wear(days)
  const { stamp: rotate, ...laid } = LAID[at % LAID.length] ?? LAID[0]
  const { name, ink, width } = STAMPS[status]
  const paper = {
    ...laid,
    '--worn': worn,
    '--blur': worn > 0 ? `${0.35 + worn * 1.25}px` : '0px',
    // Folded once it has waited for a month.
    '--corner': worn > 0.5 ? '20px' : '0px',
  }

  return (
    <li
      className={styles.sheet}
      style={paper as React.CSSProperties}
    >
      <span aria-hidden="true" className={styles.corner} />
      {at === 0 && <span aria-hidden="true" className={styles.clip} />}
      <div className={styles.written}>
        <div className="min-w-0">
          <h3 className={styles.title}>
            <Link to={`/jobs/${job_posting_id}`}>{title}</Link>
          </h3>
          <p className={styles.company}>
            <span>{company}</span>
            {!is_open && <span className={styles.gone}>Closed</span>}
          </p>
        </div>
        <dl className={styles.facts}>
          <dt>Applied</dt>
          <dd className="font-bold">{day(applied_at)}</dd>
          <dt className="mt-1">Resume sent</dt>
          <dd>
            {resume === null ? (
              'Not recorded'
            ) : (
              <Link to={`/resume-versions/${resume}`} className="font-bold underline">
                {`Version ${resume}`}
              </Link>
            )}
          </dd>
        </dl>
        <Stamp name={name} className={`justify-self-center ${ink}`} style={{ width, rotate }} />
      </div>
      <p className={styles.read}>
        {`Read in ${SECONDS} s`}
        {!answered && ` · Waiting ${days} ${days === 1 ? 'day' : 'days'}`}
      </p>
      {last && (
        <p className={styles.back}>For the evaluator. Nothing written below this line was read.</p>
      )}
    </li>
  )
}
