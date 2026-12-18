import { createContext, useContext, useId } from 'react'

import { type Problem, sentence } from '../../api/client'

/** What the API refused of the form around a field. */
export const Problems = createContext<Problem[]>([])

/** What is wrong with a value of each kind when its shape is. */
const SHAPES = {
  text: undefined,
  email: 'It is not an email address',
  url: 'Start it with http:// or https://',
  month: 'A year and a month, such as 2023-07',
}
type Kind = keyof typeof SHAPES

type Props = {
  label: string
  /** Its name in the API, such as 'links.0.url': its errors are found by it. */
  name?: string
  value: string
  onChange: (value: string) => void
  /** It can be left empty. */
  optional?: boolean
  /** What to say below it: read with it, by a screen reader too. */
  hint?: React.ReactNode
}

export function TextField({ kind = 'text', ...props }: Props & { kind?: Kind }) {
  return (
    <Field {...props} kind={kind}>
      {(control) => (
        <input
          {...control}
          type={kind}
          // For browsers that show a month as any other text.
          {...(kind === 'month' && { placeholder: '2023-07', pattern: '[0-9]{4}-[0-9]{2}' })}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        />
      )}
    </Field>
  )
}

export function TextArea(props: Props) {
  return (
    <Field {...props}>
      {(control) => (
        <textarea
          {...control}
          rows={3}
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
    <Field {...props} hint={hint}>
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
        className="size-4 accent-scope"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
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
  optional = false,
  hint,
  kind = 'text',
  children,
}: Omit<Props, 'value' | 'onChange'> & {
  kind?: Kind
  children: (control: Control) => React.ReactNode
}) {
  const id = useId()
  // An error in one item of a list is shown in the field of the whole list.
  const problem = useContext(Problems).find(
    ({ field }) => field === name || field.startsWith(`${name}.`),
  )
  const about = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean)

  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label} {optional && <span className="font-normal text-muted">(optional)</span>}
      </label>
      {children({
        id,
        required: !optional,
        className:
          'mt-1 block w-full rounded border border-muted/50 bg-white px-3 py-2 disabled:bg-pane aria-invalid:border-danger',
        'aria-invalid': problem ? true : undefined,
        'aria-describedby': about.join(' ') || undefined,
      })}
      {hint && (
        <div id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {hint}
        </div>
      )}
      {problem && (
        <p id={`${id}-problem`} className="mt-1 text-sm text-danger">
          {explain(problem, kind)}
        </p>
      )}
    </div>
  )
}

// What Pydantic says of these two names its own rules: "String should match
// pattern '^https?://\S+$'".
function explain({ type, message }: Problem, kind: Kind): string {
  if (type === 'string_too_short') return 'Required'
  if (type === 'string_pattern_mismatch') return SHAPES[kind] ?? sentence(message)
  return sentence(message)
}
