import { type JobDetail, messageOf, type Model, type PostingSummary as Summary } from '../api/client'
import { useModel, useSummarize } from '../api/queries'
import { wordCount } from '../format'
import { MissingKey } from './MissingKey'
import { Strip } from './office/TerminalStrip'
import { Typed } from './office/Typed'

/** The terminal between the user and the text: it offers to read it, and says what it read. */
export function PostingSummary({ job }: { job: JobDetail }) {
  const model = useModel('summary')
  const { summarize, reading, error } = useSummarize(job.id)
  const text = job.description_md?.trim()

  if (job.summary) return <WhatItRead summary={job.summary} />
  if (!text || model.isLoading) return null
  const keyless = model.data?.ready === false && model.data
  return (
    <Strip name="Summary" tall className="mt-[22px]">
      <div className="flex-1">
        {error ? (
          <p role="alert" className="text-[#e0a3b1]">
            {messageOf(error)}
          </p>
        ) : (
          <Typed says={reading ? 'Reading. Try to look busy.' : offer(text, model.data)} />
        )}
        {keyless && (
          <p>
            <MissingKey model={keyless} />
          </p>
        )}
      </div>
      {!keyless && (
        <button type="button" disabled={reading} onClick={summarize} className={KEY}>
          Summarize
        </button>
      )}
    </Strip>
  )
}

const KEY =
  'metal ml-[18px] min-h-9 shrink-0 px-4 pb-0.5 font-office text-sm leading-normal font-stretch-75%'

function offer(text: string, model: Model | undefined): string {
  const words = `${wordCount(text).toLocaleString('en')} words.`
  if (model?.ready === false) return `${words} I would read them, but I have no key.`
  return `${words} I can read them for you${model?.local === false ? ', on your key' : ''}.`
}

/** All at once, and not typed: it is there to save time. */
const WhatItRead = ({ summary }: { summary: Summary }) => (
  <Strip name="Summary" tall className="mt-[22px]">
    <div className="min-w-0 flex-1">
      <p className="pt-2 pb-[9px] text-[25px] leading-[26px]">{summary.work}</p>
      <div className="grid auto-cols-fr grid-flow-col gap-7">
        <Lines name="It asks for" lines={summary.requirements} />
        <Lines name="It comes with" lines={summary.conditions} />
      </div>
      <p className="mt-[9px] border-t-2 border-[#3f4c3b] pt-[7px] text-[#8fa888]">
        Read by {summary.model}. It can be wrong. So can the posting.
      </p>
    </div>
  </Strip>
)

const Lines = ({ name, lines }: { name: string; lines: string[] }) =>
  lines.length > 0 && (
    <div>
      <p className="text-[#8fa888]">{name}</p>
      <ul aria-label={name}>
        {lines.map((line, index) => (
          <li key={index} className="flex gap-[9px] before:content-['-']">
            {line}
          </li>
        ))}
      </ul>
    </div>
  )
