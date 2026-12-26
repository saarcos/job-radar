import { createContext, useContext, useId } from 'react'

import { type Problem, sentence } from '../../api/client'
import { splitList } from '../../facts'

/** What the API refused of the form around a field. */
export const Problems = createContext<Problem[]>([])

/**
 * What to check of a text before storing it, by the text itself: changing it
 * clears the doubt. Only a resume that a model read has any.
 */
export const Doubts = createContext<ReadonlyMap<string, string>>(new Map())

/** One item of a bigger form: the names of its fields start at its path. */
export function Within({ path, children }: { path: string; children: React.ReactNode }) {
  const problems = useContext(Problems)
  const inside = problems
    .filter(({ field }) => field.startsWith(`${path}.`))
    .map((problem) => ({ ...problem, field: problem.field.slice(path.length + 1) }))
  return <Problems value={inside}>{children}</Problems>
}

/**
 * A box to write in, on the paper of the office: drawn, and paler than the
 * sheet. Elsewhere it changes nothing.
 */
export const ON_PAPER =
  'office:min-h-[38px] office:border-2 office:border-[#55584a] office:bg-[#e6e6d5] office:px-[9px] office:py-[7px]'

/** What a field says below it, on paper. */
const HINT = 'text-sm text-muted office:text-[13px] office:text-[#3c3f34]'

/** What is wrong with a value of each kind when its shape is. */
const SHAPES = {
  text: undefined,
  email: 'It is not an email address',
  url: 'Start it with http:// or https://',
  month: 'A year and a month, such as 2023-07',
  number: undefined,
}
type Kind = keyof typeof SHAPES

type Props = {
  /** Its name. In another language, inside something that says which. */
  label: React.ReactNode
  /** Its name in the API, such as 'links.0.url': its errors are found by it. */
  name?: string
  value: string
  onChange: (value: string) => void
  /** It can be left empty. */
  optional?: boolean
  /** What to say below it: read with it, by a screen reader too. */
  hint?: React.ReactNode
  /** Something above it already says its name on the screen. */
  labelled?: boolean
}

type TextProps = Props & {
  kind?: Kind
  /** The lowest and the highest, for a number. */
  min?: number
  max?: number
}

export function TextField({ kind = 'text', min, max, ...props }: TextProps) {
  return (
    <Field {...props} kind={kind}>
      {(control) => (
        <input
          {...control}
          type={kind}
          min={min}
          max={max}
          // For browsers that show a month as any other text.
          {...(kind === 'month' && { placeholder: '2023-07', pattern: '[0-9]{4}-[0-9]{2}' })}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        />
      )}
    </Field>
  )
}

type AreaProps = Props & {
  /** How many lines it has at first, to grow with what is written. If not, it is always 3. */
  grows?: number
}

export function TextArea({ grows, ...props }: AreaProps) {
  return (
    <Field {...props}>
      {({ className, ...control }) => (
        <textarea
          {...control}
          className={grows ? `${className} field-sizing-content` : className}
          rows={grows ?? 3}
          // Its lines, its padding and its border.
          style={grows ? { minHeight: `calc(${grows}lh + 18px)` } : undefined}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        />
      )}
    </Field>
  )
}

type SelectProps = Props & {
  /**
   * The value and the text of each one, in order. Not an object: its keys that
   * are numbers, as ids are, would come first and from lowest to highest.
   */
  options: [value: string, text: string][]
  /** What it says when nothing is chosen. */
  empty?: string
}

export function Select({ options, empty = 'Choose one', ...props }: SelectProps) {
  return (
    <Field {...props}>
      {(control) => (
        <select
          {...control}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        >
          <option value="">{empty}</option>
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

/** A list written with commas, in a box that grows with it. */
export function ListField({
  hint = 'Separated by commas, as they are printed.',
  ...props
}: Props) {
  return (
    <Field {...props} hint={hint} list>
      {({ className, ...control }) => (
        <textarea
          {...control}
          className={`${className} field-sizing-content`}
          rows={2}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        />
      )}
    </Field>
  )
}

export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex w-fit items-center gap-2">
      <input
        type="checkbox"
        className="size-4 accent-scope office:size-5 office:accent-sheet-ink"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}

type CheckboxesProps = {
  label: string
  /** As in a text field: its errors are found by it. */
  name: string
  /** The value and the text of each one, in order. */
  options: [value: string, text: string][]
  /** The values marked. */
  values: string[]
  onChange: (values: string[]) => void
  hint?: React.ReactNode
}

/** Any number of options, all in sight. */
export function Checkboxes({ label, name, options, values, onChange, hint }: CheckboxesProps) {
  const id = useId()
  const problem = useProblem(name)
  const about = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean)
  return (
    <fieldset aria-describedby={about.join(' ') || undefined}>
      <legend className="text-sm font-medium office:font-bold">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
        {options.map(([value, text]) => (
          <Checkbox
            key={value}
            label={text}
            checked={values.includes(value)}
            onChange={(checked) =>
              onChange(checked ? [...values, value] : values.filter((one) => one !== value))
            }
          />
        ))}
      </div>
      <About id={id} hint={hint} problem={problem} />
    </fieldset>
  )
}

type Control = {
  id: string
  required: boolean
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

/** A label, its control, and what there is to say about it. */
function Field({
  label,
  name,
  value,
  optional = false,
  hint,
  labelled = false,
  kind = 'text',
  list = false,
  children,
}: Omit<Props, 'onChange'> & {
  kind?: Kind
  /** The value is several texts, as splitList() reads them. */
  list?: boolean
  children: (control: Control) => React.ReactNode
}) {
  const id = useId()
  const problem = useProblem(name)
  const doubts = useContext(Doubts)
  const doubt = (list ? splitList(value) : [value])
    .flatMap((text) => doubts.get(text) ?? [])
    .join(' ')
  const about = [
    hint && `${id}-hint`,
    doubt && `${id}-doubt`,
    problem && `${id}-problem`,
  ].filter(Boolean)

  return (
    <div>
      <label
        htmlFor={id}
        className={labelled ? 'sr-only' : 'text-sm font-medium office:font-bold'}
      >
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {children({
        id,
        required: !optional,
        className: `mt-1 block w-full rounded border border-muted/50 bg-white px-3 py-2 disabled:bg-pane aria-invalid:border-danger ${ON_PAPER} office:aria-invalid:border-[3px] office:aria-invalid:border-[#6f2a3d] office:aria-invalid:px-2 office:aria-invalid:py-1.5 office:disabled:resize-none office:disabled:border-dashed office:disabled:border-[#6d7060] office:disabled:bg-transparent`,
        'aria-invalid': problem ? true : undefined,
        'aria-describedby': about.join(' ') || undefined,
      })}
      <About id={id} hint={hint} problem={problem} kind={kind}>
        {doubt && <Doubt id={`${id}-doubt`}>{doubt}</Doubt>}
      </About>
    </div>
  )
}

/** An error in one item of a list is shown in the field of the whole list. */
const useProblem = (name: string | undefined) =>
  useContext(Problems).find(({ field }) => field === name || field.startsWith(`${name}.`))

type AboutProps = {
  id: string
  hint: React.ReactNode
  problem: Problem | undefined
  kind?: Kind
  children?: React.ReactNode
}

/** What there is to say below a field. */
const About = ({ id, hint, problem, kind = 'text', children }: AboutProps) => (
  <>
    {hint && (
      <div id={`${id}-hint`} className={`mt-1 ${HINT}`}>
        {hint}
      </div>
    )}
    {children}
    {problem && (
      <p
        id={`${id}-problem`}
        className="mt-1 text-sm text-danger office:font-bold office:before:content-['!_']"
      >
        {explain(problem, kind)}
      </p>
    )}
  </>
)

/** On paper, a strip of tape printed by the terminal: it is the one that doubts. */
export const Doubt = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <p
    id={id}
    className="mt-1 text-sm text-danger office:mt-1.5 office:table office:bg-[#10160f] office:px-2.5 office:pt-[3px] office:pb-1 office:font-screen office:text-xl office:leading-5 office:text-balance office:text-[#cfe8c6] office:[font-stretch:normal]"
  >
    {children}
  </p>
)

// What Pydantic says of these two names its own rules: "String should match
// pattern '^https?://\S+$'".
function explain({ type, message }: Problem, kind: Kind): string {
  if (type === 'string_too_short') return 'Required'
  if (type === 'string_pattern_mismatch') return SHAPES[kind] ?? sentence(message)
  return sentence(message)
}
