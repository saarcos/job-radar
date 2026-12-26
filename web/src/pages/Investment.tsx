import {
  type ApplicationSummary,
  messageOf,
  type Spend,
  type TaskSpend,
} from '../api/client'
import { useApplications, useSpend } from '../api/queries'
import { EvaluatorWindow } from '../components/Evaluator'
import { Header } from '../components/Header'
import { Stamp } from '../components/Stamp'
import { dollars } from '../format'
import { OUTCOMES } from '../outcomes'
import { A_LEVEL, customer } from './customer'
import styles from './Investment.module.css'

/** What the user has spent on the model, and what became of their applications. */
export function Investment() {
  const spend = useSpend()
  const applications = useApplications()

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Investment" />
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-[1920px] grid-cols-[clamp(420px,30vw,540px)_minmax(0,1fr)] gap-6 px-6 pb-10">
          <div className={styles.printer}>
            <section aria-label="Receipt" className={`paper bg-sheet ${styles.receipt}`}>
              <div className="flex items-start justify-between gap-4">
                <h2 className="text-[38px]">Investment</h2>
                {spend.data && spend.data.generations > 0 && (
                  <Stamp
                    name="goodWork"
                    className="-mr-2 mt-0.5 -mb-[22px] w-[168px] shrink-0 rotate-5 bg-stamp"
                  />
                )}
              </div>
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
              {spend.data && <SmallPrint spend={spend.data} />}
            </section>
          </div>
          {spend.data && (
            <div className="flex min-w-0 flex-col gap-6 pt-6">
              {spend.data.by_task.length > 0 && <ByTask lines={spend.data.by_task} />}
              <Offer spend={spend.data} />
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

const RULE = 'mt-[18px] border-t-2 border-ink'
const UNKNOWN = 'Unknown'

function Cost({ spend }: { spend: Spend }) {
  const { calls, unpriced_calls: unpriced, generations, resumes, average_resume_usd: average } = spend
  return (
    <>
      {calls === 0 ? (
        <p className="mt-4">
          {spend.by_task.length > 0
            ? 'Nothing has been paid for yet.'
            : 'No model has been called yet.'}
        </p>
      ) : (
        <>
          <Total amount={unpriced === calls ? UNKNOWN : dollars(spend.cost_usd)} />
          {unpriced < calls && (
            <p className="mt-4 font-semibold">Your investment is valued by the system.</p>
          )}
          <Figures
            label="Cost"
            className={`${RULE} gap-12 pt-3`}
            figures={{
              Generations: generations,
              ...(resumes > 0 && {
                'Average resume': average === null ? UNKNOWN : dollars(average),
              }),
            }}
          />
        </>
      )}
      <Card generations={generations} />
    </>
  )
}

/** As large as the receipt lets it be: a long amount is smaller. */
function Total({ amount }: { amount: string }) {
  const [currency, figure] = amount.startsWith('US$') ? ['US$', amount.slice(3)] : ['', amount]
  const size = currency ? Math.min(124, Math.floor(700 / (figure.length + 1.2))) : 48
  return (
    <p
      data-testid="total"
      className="mt-4 font-display leading-[0.86] font-extrabold"
      style={{ fontSize: size }}
    >
      {currency && <span className="mr-2.5 text-[0.34em]">{currency}</span>}
      {figure}
    </p>
  )
}

/** How each stamp fell on its box: they are all set by hand. */
const FELL = [
  { name: 'paid1', rotate: '-7deg', left: '1%', top: '-3%' },
  { name: 'paid2', rotate: '5deg', left: '3%', top: '-8%' },
  { name: 'paid1', rotate: '-12deg', left: '-8%', top: '2%' },
  { name: 'paid3', rotate: '3deg', left: '-2%', top: '-6%' },
  { name: 'paid2', rotate: '9deg', left: '-9%', top: '4%' },
  { name: 'paid3', rotate: '-4deg', left: '2%', top: '-9%' },
  { name: 'paid1', rotate: '8deg', left: '-6%', top: '1%' },
  { name: 'paid2', rotate: '-10deg', left: '-2%', top: '-4%' },
  { name: 'paid3', rotate: '4deg', left: '-8%', top: '-2%' },
  { name: 'paid1', rotate: '-6deg', left: '-3%', top: '-5%' },
] as const

/** The card of a customer of the models: a stamp for each generation. */
function Card({ generations }: { generations: number }) {
  const { level, paid, left, next } = customer(generations)
  return (
    <>
      <div className={`${RULE} flex items-baseline justify-between gap-3 pt-4`}>
        <h3 className="text-[30px]">Model customer</h3>
        <span className="font-semibold">Level {level}</span>
      </div>
      <div
        // One thing for a screen reader, and not ten stamps.
        role="img"
        aria-label={`Generation card: ${paid} of ${A_LEVEL} paid`}
        className="mt-3 grid grid-cols-5 gap-2"
      >
        {FELL.map(({ name, ...style }, index) => (
          <span
            key={index}
            className="relative flex aspect-square items-center justify-center border-2 border-[#55584a] font-display text-[28px] leading-none font-extrabold text-[#4b4d3e]"
          >
            {index < paid ? (
              <Stamp name={name} className="absolute w-[106%] bg-stamp" style={style} />
            ) : (
              index + 1
            )}
          </span>
        ))}
      </div>
      <p className="mt-3">
        {`You are ${left} ${left === 1 ? 'generation' : 'generations'} away from your next level: ${next}.`}
      </p>
    </>
  )
}

function SmallPrint({ spend: { calls, unpriced_calls: unpriced } }: { spend: Spend }) {
  if (calls === 0) return null
  return (
    <div className={`${RULE} pt-3 text-xs`}>
      <p>
        Estimated at the public price on the day of each call. Your provider's bill may differ.
      </p>
      {unpriced > 0 && (
        <p className="mt-1">
          {`Not included: ${unpriced} ${unpriced === 1 ? 'call' : 'calls'} to a model with no known price.`}
        </p>
      )}
    </div>
  )
}

const TASKS: Record<TaskSpend['task'], string> = {
  resume: 'Adapted resumes',
  import: 'First resume',
  summary: 'Summaries',
  interest: 'Reasons to apply',
}

/** What each task has cost on each model, the dearest first. */
function ByTask({ lines }: { lines: TaskSpend[] }) {
  return (
    <section aria-label="By task" className="paper bg-pane px-6 pt-4 pb-[18px]">
      <h3 className="text-[30px]">By task</h3>
      <table className="mt-2 w-full table-fixed text-right [&_:is(td,th)]:pl-4 [&_:is(td,th)]:font-normal [&_:is(td,th):first-child]:pl-0 [&_:is(td,th):nth-child(-n+2)]:text-left">
        <thead className="border-b-2 border-ink [&_th]:pb-[5px]">
          <tr>
            <th scope="col" className="w-[24%]">
              Task
            </th>
            <th scope="col" className="w-[30%]">
              Model
            </th>
            <th scope="col">Done</th>
            <th scope="col">Cost</th>
            <th scope="col">Average</th>
          </tr>
        </thead>
        <tbody className="[&_td]:font-display [&_td]:text-[26px] [&_td]:leading-none [&_td]:font-extrabold! [&_tr+tr]:border-t [&_tr+tr]:border-[#7f8069]">
          {lines
            .toSorted((a, b) => Number(b.cost_usd) - Number(a.cost_usd))
            .map(({ task, model, calls, unpriced_calls, generations, cost_usd }) => (
              <tr key={`${task} ${model}`} className="[&>*]:pt-[9px] [&>*]:pb-2 last:[&>*]:pb-0">
                <th scope="row">{TASKS[task]}</th>
                <th scope="row" className="wrap-anywhere">
                  {model}
                </th>
                <td>{generations}</td>
                <td>{unpriced_calls === calls ? UNKNOWN : dollars(cost_usd)}</td>
                <td>
                  {unpriced_calls > 0 || generations === 0
                    ? UNKNOWN
                    : dollars(String(Number(cost_usd) / generations))}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {lines.some(({ local }) => local) && (
        <p className="mt-3 border-t-2 border-ink pt-3">
          You saved on the model. Your graphics card was not consulted.
        </p>
      )}
    </section>
  )
}

const UPGRADE = ['Perhaps it was', 'never you.', 'Perhaps it was', 'the model.']
const NO_UPGRADE = ['Perhaps it was', 'never the model.', 'Perhaps it was', 'you.']

/** What a machine recommends after a rejection: a larger machine. */
function Offer({ spend: { resumes, larger_model: larger } }: { spend: Spend }) {
  return (
    <section
      aria-label="Recommended for you"
      className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] border-2 border-line bg-scope"
    >
      <div className={`flex flex-col px-6 pt-[22px] pb-5 ${styles.pitch}`}>
        <h3 className="text-2xl text-muted">Recommended for you</h3>
        <p className={`mt-4 font-display font-extrabold ${styles.motto} ${larger ? '' : styles.longer}`}>
          {(larger ? UPGRADE : NO_UPGRADE).map((line, index) => (
            <span key={index} className="block">
              {`${line} `}
            </span>
          ))}
        </p>
        {larger?.cost_usd && resumes > 0 && (
          <div className="mt-[22px]">
            <p className="text-base">
              {`Your ${resumes} ${resumes === 1 ? 'resume' : 'resumes'} on a larger model: `}
              <span className="mt-[5px] mb-1.5 block font-display text-[52px] leading-none font-extrabold">
                {`${dollars(larger.cost_usd)}. `}
              </span>
              Same resume, better grammar.
            </p>
            <p className="mt-2 text-xs text-muted">
              {`Estimated: the tokens of those resumes, at the public price of ${larger.model}.`}
            </p>
          </div>
        )}
        {larger && (
          <div className="mt-auto pt-6">
            <p className="border-t-2 border-line pt-3.5 leading-[1.8]">
              How to upgrade: change <Code>LLM_MODEL</Code> in your <Code>.env</Code> file. We
              cannot do everything.
            </p>
          </div>
        )}
      </div>
      <div className={`px-[22px] pt-6 pb-20 ${styles.scene}`}>
        <EvaluatorWindow says="Results not included." />
      </div>
    </section>
  )
}

const Code = ({ children }: { children: string }) => (
  <code className="bg-[#31352a] px-[5px] pt-0.5 pb-[3px] font-[inherit] text-sweep">
    {children}
  </code>
)

function Summary({ applications }: { applications: ApplicationSummary[] }) {
  const figures = { Sent: applications.length, Waiting: 0, Answered: 0, Ignored: 0 }
  for (const { status } of applications) figures[OUTCOMES[status]] += 1
  return (
    <>
      <h3 className={`${RULE} pt-4 text-[26px]`}>Application summary</h3>
      <Figures
        label="Application summary"
        className="mt-2 justify-between gap-3"
        figures={figures}
      />
      <p className="mt-3">Your investment does not guarantee results. Nor does it prevent them.</p>
    </>
  )
}

type FiguresProps = {
  label: string
  className: string
  figures: Record<string, string | number>
}

const Figures = ({ label, className, figures }: FiguresProps) => (
  <dl role="group" aria-label={label} className={`flex ${className}`}>
    {Object.entries(figures).map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd className="pt-[3px] font-display text-4xl leading-none font-extrabold">{value}</dd>
      </div>
    ))}
  </dl>
)

/** One of the two parts, while it loads or if it could not. */
const NotHere = ({ what, error }: { what: string; error: Error | null }) => (
  <p
    role={error ? 'alert' : undefined}
    className={`${RULE} pt-4 ${error ? 'font-bold text-danger' : ''}`}
  >
    {error ? `${what} could not be read. ${messageOf(error)}` : 'Loading'}
  </p>
)
