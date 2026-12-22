import { messageOf } from '../api/client'
import { useApplications } from '../api/queries'
import { BigTerminal } from '../components/office/BigTerminal'
import { NightOffice } from '../components/office/NightOffice'
import { KEY } from '../components/office/paper'
import { Typed } from '../components/office/Typed'
import styles from './Applications.module.css'
import { Folder } from './applications/Folder'
import { LOOKING, LOST, tally } from './applications/lines'
import { ReadingEvaluator } from './applications/ReadingEvaluator'

/**
 * Everything the user applied to, whatever became of its posting. Each one is
 * changed in its posting, and only read here.
 */
export function Applications() {
  const { data: applications, dataUpdatedAt, error, isFetching, refetch } = useApplications()
  const failed = error !== null && !isFetching
  const says = applications ? tally(applications) : failed ? LOST : LOOKING

  return (
    <NightOffice page="Applications" columns={`${styles.columns}`} className={styles.room}>
      <Folder applications={applications} now={dataUpdatedAt}>
        <div className={styles.closed}>
          <Tie />
          <div className={styles.label}>
            <h2 className="text-[44px]">Applications</h2>
            {failed ? (
              <>
                <div role="alert" className="mt-2 text-[15px]">
                  <p className="font-bold">The applications could not be loaded.</p>
                  <p>{messageOf(error)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className={`${KEY} mt-4 min-h-10 px-[22px] pb-0.5`}
                >
                  Try again
                </button>
              </>
            ) : (
              <p role="status" className="mt-2 text-[15px]">
                Loading
              </p>
            )}
          </div>
        </div>
      </Folder>
      <aside aria-label="At the window" className="relative min-w-0">
        <ReadingEvaluator busy={applications !== undefined && applications.length > 0} />
        <BigTerminal
          small
          picture="Your terminal, on the counter in front of the window."
          says={says}
          className={styles.terminal}
        >
          <Typed says={says} />
        </BigTerminal>
      </aside>
    </NightOffice>
  )
}

/** What keeps the folder closed: a string around its two buttons. */
const Tie = () => (
  <svg
    width="46"
    height="96"
    viewBox="0 0 46 96"
    fill="none"
    aria-hidden="true"
    className="mb-[26px]"
  >
    <path
      d="M23 14C4 26 42 66 23 82M23 14C42 30 2 62 23 82M23 82C30 88 38 90 40 95"
      stroke="#e6e0c4"
      strokeWidth="3"
    />
    {[14, 82].map((y) => (
      <g key={y}>
        <circle cx="23" cy={y} r="11" fill="#6f2a3d" stroke="#3a1520" strokeWidth="2" />
        <circle cx="23" cy={y} r="3" fill="#c9cab0" />
      </g>
    ))}
  </svg>
)
