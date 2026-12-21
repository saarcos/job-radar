import type { components } from '../../web/src/api/schema'
import { type Posting, readPosting } from './read.ts'

/** Where docker-compose.yml serves Job Radar. host_permissions in the manifest has it too. */
const JOBRADAR = 'http://127.0.0.1:8000'
const EXCERPT_LENGTH = 300

const page = document.querySelector('main') as HTMLElement

/** Read the posting in the tab where the popup was opened, and show it. */
async function open() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined || !tab.url?.startsWith('https://www.linkedin.com/')) {
    return fail('Open a LinkedIn job posting first.')
  }
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: readPosting,
  })
  const reading = injected?.result ?? { missing: 'posting' }
  if ('posting' in reading) return show(reading.posting)
  fail(
    reading.missing === 'posting'
      ? 'Open a LinkedIn job posting first.'
      : `Couldn't read the ${reading.missing} from this page.`,
  )
}

function show(posting: Posting) {
  const where = [posting.workplace_type, posting.location].filter((one) => one !== null)
  const button = element('button', 'Send to Job Radar')
  button.type = 'button'
  button.addEventListener('click', () => void send(posting, button))
  page.replaceChildren(
    element('h1', posting.title),
    element('p', posting.company),
    ...(where.length > 0 ? [element('p', where.join(', '))] : []),
    element('p', excerpt(posting.description_html), 'excerpt'),
    button,
  )
}

async function send(posting: Posting, button: HTMLButtonElement) {
  page.querySelector('[role=alert]')?.remove()
  button.disabled = true
  button.textContent = 'Sending'
  let problem
  try {
    const response = await fetch(`${JOBRADAR}/api/jobs/linkedin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(posting),
    })
    if (response.ok) {
      return sent((await response.json()) as components['schemas']['HandpickedOut'])
    }
    problem = await refusal(response)
  } catch {
    problem = `Job Radar is not running at ${JOBRADAR}.`
  }
  button.disabled = false
  button.textContent = 'Send to Job Radar'
  button.before(alert(problem))
}

/** In place of the button: there is nothing else to do here. */
function sent({ id, new: isNew }: components['schemas']['HandpickedOut']) {
  const link = element('a', 'Open in Job Radar')
  link.href = `${JOBRADAR}/jobs/${id}?handpicked=1`
  link.target = '_blank'
  const status = element('p', isNew ? 'Saved. ' : 'Already in Job Radar. ')
  status.setAttribute('role', 'status')
  status.append(link)
  page.querySelector('button')?.replaceWith(status)
  link.focus()
}

/** Why the API did not store it: a text, or a list of what is wrong with each field. */
async function refusal(response: Response): Promise<string> {
  type Problem = { loc: (string | number)[]; msg: string }
  const body = (await response.json().catch(() => null)) as { detail?: string | Problem[] } | null
  const detail = Array.isArray(body?.detail)
    ? body.detail.map(({ loc, msg }) => `${loc.slice(1).join('.')}: ${msg}`).join('; ')
    : (body?.detail ?? `it answered ${response.status}`)
  return `Job Radar refused it: ${detail}`
}

/** How the description starts, in one line: what starts a new one becomes a space. */
function excerpt(html: string): string {
  const spaced = html.replace(/<(?=\/?(?:br|p|div|ul|ol|li|h\d)\b)/gi, ' <')
  const { body } = new DOMParser().parseFromString(spaced, 'text/html')
  const text = (body.textContent ?? '').replace(/\s+/g, ' ').trim()
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text
}

const fail = (why: string) => page.replaceChildren(alert(why))

function alert(why: string) {
  const line = element('p', why)
  line.setAttribute('role', 'alert')
  return line
}

/** With text, never HTML: it comes from a page. */
function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text: string, className = '') {
  const made = document.createElement(tag)
  made.textContent = text
  if (className) made.className = className
  return made
}

void open()
