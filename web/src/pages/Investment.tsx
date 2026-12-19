import {
  type ApplicationStatus,
  type ApplicationSummary,
  messageOf,
  type Spend,
} from '../api/client'
import { useApplications, useSpend } from '../api/queries'
import { Header } from '../components/Header'
import { dollars } from '../format'

/** What the user has spent on the model, and what became of their applications. */
export function Investment() {
  const spend = useSpend()
  const applications = useApplications()

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Investment" />
      <main className="min-h-0 flex-1 overflow-auto px-5 py-6 md:px-10">
        <div className="max-w-md space-y-6">
          <h2 className="text-2xl font-semibold">Investment</h2>
          {spend.data ? (
            <Cost spend={spend.data} />
          ) : (
            <NotHere what="The cost" error={spend.error} />
          )}
          {applications.data ? (
            <Summary applications={applications.data} />
          ) : (
            <NotHere what="Your applications" error={applications.error} />
          )}
        </div>
      </main>
    </div>
  )
}

function Cost({ spend }: { spend: Spend }) {
  const { calls, unpriced_calls: unpriced, generations, average_cost_usd: average } = spend
  if (calls === 0) return <p className="text-muted">No model has been called yet.</p>
  return (
    <div className="space-y-4">
      <p className="text-4xl font-semibold">
        {unpriced === calls ? UNKNOWN : dollars(spend.cost_usd)}
      </p>
      <p>Your investment is valued by the system.</p>
      <Figures
        label="Cost"
        figures={{
          Generations: generations,
          'Average cost': average === null ? UNKNOWN : dollars(average),
        }}
      />
      <div className="text-sm text-muted">
        <p>
          Estimated at the public price on the day of each call. Your provider's bill may differ.
        </p>
        {unpriced > 0 && (
          <p>
            {`Not included: ${unpriced} ${unpriced === 1 ? 'call' : 'calls'} to a model with no known price.`}
          </p>
        )}
      </div>
    </div>
  )
}

const UNKNOWN = 'Unknown'

/** Where each application is counted, by how it is going now. */
const OUTCOMES: Record<ApplicationStatus, 'Waiting' | 'Answered' | 'Ignored'> = {
  applied: 'Waiting',
  screening: 'Answered',
  interview: 'Answered',
  offer: 'Answered',
  rejected: 'Answered',
  ghosted: 'Ignored',
}

function Summary({ applications }: { applications: ApplicationSummary[] }) {
  const figures = { Sent: applications.length, Waiting: 0, Answered: 0, Ignored: 0 }
  for (const { status } of applications) figures[OUTCOMES[status]] += 1
  return (
    <section className="space-y-3 border-t border-hover pt-5">
      <h3 className="font-semibold">Application summary</h3>
      <Figures label="Application summary" figures={figures} />
      <p className="text-sm text-muted">
        Your investment does not guarantee results. Nor does it prevent them.
      </p>
    </section>
  )
}

function Figures({
  label,
  figures,
}: {
  label: string
  figures: Record<string, string | number>
}) {
  return (
    <dl role="group" aria-label={label} className="flex flex-wrap gap-x-10 gap-y-3">
      {Object.entries(figures).map(([name, value]) => (
        <div key={name}>
          <dt className="text-sm text-muted">{name}</dt>
          <dd className="text-xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** One of the two parts, while it loads or if it could not. */
function NotHere({ what, error }: { what: string; error: Error | null }) {
  return (
    <p role={error ? 'alert' : undefined} className={error ? 'text-danger' : 'text-muted'}>
      {error ? `${what} could not be read. ${messageOf(error)}` : 'Loading'}
    </p>
  )
}
