import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { type FactsDraft, sentence } from '../api/client'
import {
  FakeApi,
  importedFacts,
  importedJob,
  importedProject,
  localModel,
  noFacts,
  posting,
  profile,
  project,
  refusal,
  run,
  skills,
  suggestions,
} from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'
import { Review } from './welcome/Review'

let api: FakeApi

// A stamp takes a moment to fall, and a stored resume another to be told: none
// here, unless a test waits for one.
const pauses = vi.hoisted(() => ({ stamp: 0, stillStamp: 0, saved: 0 }))
vi.mock('./welcome/pauses', () => ({ PAUSES: pauses }))

beforeEach(() => {
  api = new FakeApi()
  api.facts = noFacts()
  Object.assign(pauses, { stamp: 0, stillStamp: 0, saved: 0 })
})

const field = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name })
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
/** A month has no role of its own; nor can it be typed outside a browser. */
const month = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const pick = (label: string, value: string) =>
  fireEvent.change(month(label), { target: { value } })
const step = () => screen.getByRole('heading', { level: 2 }).textContent

const welcome = () => screen.findByRole('heading', { level: 2, name: 'Start with your resume' })
const postings = () => screen.getByRole('link', { name: 'Postings' })

const GREETING =
  "Evening, applicant. A machine will read your resume before any person does. It takes 0.4 seconds. We'll make them count."
/** Thirty words or more, as a model needs. */
const TOLD =
  'I work at Acme since March 2021 as a developer. I made the billing service with Python and Postgres: closing the month took two days, now it takes an hour. Before that, support at Globex.'
const tell = async (user: UserEvent) => {
  await user.click(field('What you have done'))
  await user.paste(TOLD)
}
const terminal = () => screen.getByRole('region', { name: 'Your terminal says' })
/** What the terminal says, whole, as a screen reader hears it. */
const says = () => within(terminal()).getByRole('status').textContent
const evaluator = () =>
  within(screen.getByRole('region', { name: 'Evaluator' })).getByTestId('evaluator-line')
    .textContent
/** How much of the welcome is done, on the last length of its duct. */
const duct = () => screen.getByTestId('duct-done').textContent

/** What is pressed at the foot of each step of the review. */
const press = () => button(/^(Next|Save my resume|Saving)$/)
/** Press Next, and wait for its stamp to fall: the next step comes after it. */
async function pressNext(user: UserEvent, times = 1) {
  for (let i = 0; i < times; i++) {
    await user.click(button('Next'))
    await waitFor(() => expect(press().disabled).toBe(false))
  }
}
/** What asks before leaving, with what it says would be lost. */
const leaving = (description: string) =>
  screen.getByRole('alertdialog', { name: 'Your changes are not saved', description })

/** The review of something a model read, on its own: what comes after it is not here. */
function review(draft: Partial<FactsDraft> = {}) {
  const start: FactsDraft = { facts: importedFacts(), doubts: [], ...draft }
  const onSaved = vi.fn()
  const { user, ...screen } = renderScreen('/review', [
    { path: '/review', element: <Review start={start} onSaved={onSaved} /> },
  ])
  const next = (times = 1) => pressNext(user, times)
  return { user, next, onSaved, ...screen }
}

describe('a user without a resume', () => {
  test.each(['/', '/applications', '/resume', '/jobs/1'])(
    'starts at the welcome, whatever they open: %s',
    async (address) => {
      const { currentAddress } = renderScreen(address)

      await welcome()

      expect(currentAddress()).toBe('/welcome')
    },
  )

  test('can skip it, and it does not come back until they enter again', async () => {
    const { user, currentAddress } = renderScreen('/')
    await welcome()

    await user.click(screen.getByRole('link', { name: 'Skip for now' }))
    expect(currentAddress()).toBe('/')
    await user.click(screen.getByRole('link', { name: 'Resume' }))
    expect(await screen.findByRole('link', { name: 'Start with your resume' })).toBeDefined()
    expect(currentAddress()).toBe('/resume')

    cleanup()
    renderScreen('/resume')
    await welcome()
  })

  test('is not sent there with something written, even without a profile', async () => {
    api.facts = { ...noFacts(), skills: skills({ Languages: ['Python'] }) }
    const { currentAddress } = renderScreen('/resume')

    await screen.findByRole('link', { name: 'Start with your name' })

    expect(currentAddress()).toBe('/resume')
  })

  test('is not sent there by deleting the last thing in it', async () => {
    api.facts = { ...noFacts(), projects: [project(1)] }
    const { user, currentAddress } = renderScreen('/resume/projects/1')

    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(await screen.findByRole('button', { name: 'Delete it' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume'))
    expect(await screen.findByRole('link', { name: 'Start with your resume' })).toBeDefined()
    expect(api.facts).toEqual(noFacts())
  })

  test('is not sent there if the API does not answer', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    const { currentAddress } = renderScreen('/resume')

    await screen.findByRole('alert')

    expect(currentAddress()).toBe('/resume')
  })

  test('changes the one they have, instead of starting again', async () => {
    api.facts = new FakeApi().facts
    const { currentAddress } = renderScreen('/welcome')

    await waitFor(() => expect(currentAddress()).toBe('/resume'))
  })
})

describe('the office', () => {
  test('the terminal greets, and the evaluator has received nothing', async () => {
    renderScreen('/welcome')
    await welcome()

    expect(says()).toBe(GREETING)
    expect(evaluator()).toBe('No file received.')
  })

  test('a screen reader hears each line once, whole, and not word by word', async () => {
    renderScreen('/welcome')
    await welcome()

    expect(within(terminal()).getAllByRole('status')).toHaveLength(1)
    // What is typed word by word is for the eyes.
    const typed = within(terminal()).getByTestId('terminal-words')
    expect(typed.getAttribute('aria-hidden')).toBe('true')
    expect(typed.textContent?.trim()).toBe(GREETING)
  })

  test('each way says what it takes, and the terminal comments on it', async () => {
    const { user } = renderScreen('/welcome')
    await welcome()

    expect(screen.getByText('Input: 1 PDF, 5 MB')).toBeDefined()
    expect(screen.getAllByText('Run time: under 1 min')).toHaveLength(2)
    expect(screen.getByText('Run time: yours')).toBeDefined()
    expect(screen.getByText('Fools: 1 machine, by being one')).toBeDefined()
    expect(screen.getByText('Output: what machines like to hear')).toBeDefined()
    expect(screen.getByText('Your machines: 0. Theirs: 1')).toBeDefined()
    await user.hover(button('Fill it in by hand'))
    expect(says()).toBe("By hand is free and private. I'm not judging. I'm timing.")
    await user.hover(button('Import a PDF'))
    expect(says()).toBe('I recommend the first two. Conflict of interest: declared.')
  })

  test('the way out is always in the same place, and says that nothing is lost', async () => {
    renderScreen('/welcome')
    await welcome()

    const out = screen.getByRole('link', {
      name: 'Skip for now',
      description: 'Nothing is lost. It is under Resume whenever you want it.',
    })
    expect(out.getAttribute('href')).toBe('/')
  })
})

describe('without the key of the model', () => {
  beforeEach(() => {
    // The other task has its key: only the one of this screen counts.
    api.models.import = {
      name: 'gpt-example',
      key: 'OPENAI_API_KEY',
      ready: false,
      local: false,
    }
  })

  test('it says how to set it, and what can be done without it', async () => {
    const { user } = renderScreen('/welcome')

    expect(await screen.findByText(/OPENAI_API_KEY/)).toBeDefined()
    expect(screen.getByText('docker compose up -d')).toBeDefined()
    expect(button('Import a PDF').disabled).toBe(true)
    expect(button('Tell it in your own words').disabled).toBe(true)
    expect(screen.getAllByText('Switched off: it needs the key.')).toHaveLength(2)
    // Nothing else of what they would do, so that the one that works is in sight.
    expect(screen.queryByText(/You have one already/)).toBeNull()
    expect(screen.queryByText('Input: 1 PDF, 5 MB')).toBeNull()
    expect(screen.getByText('Input: 6 forms')).toBeDefined()
    expect(says()).toBe("No key found. By hand is available. I'd say 'by choice', but I'd be lying.")
    await user.hover(button('Fill it in by hand'))
    expect(says()).toBe("No key found. By hand is available. I'd say 'by choice', but I'd be lying.")
    await user.click(button('Fill it in by hand'))

    expect(step()).toBe('Profile')
  })
})

describe('without the key, when resumes are adapted with a model that needs none', () => {
  test('it does not say that they cannot be adapted', async () => {
    api.models.resume = localModel()
    api.models.import.ready = false
    renderScreen('/welcome')

    expect(
      await screen.findByText(/Without it, you can only fill in your resume by hand\.$/),
    ).toBeDefined()
    expect(screen.queryByText(/cannot be adapted/)).toBeNull()
  })
})

describe('with a local model', () => {
  beforeEach(() => {
    api.models.import = localModel()
  })

  test.each([
    ['Import a PDF', 'Its text, with your name, email and phone, is read by qwen3.5:9b'],
    ['Tell it in your own words', 'What you write is read by qwen3.5:9b'],
  ])('%s says that nothing leaves the computer, and that it is free', async (way, read) => {
    const { user } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: way }))

    const notice = (await screen.findByText(read)).parentElement!
    expect(notice.textContent).toBe(
      `${read}, on your own computer, and costs nothing. Nothing is stored until you review it.`,
    )
    expect(screen.queryByText(/sent to|charged/)).toBeNull()
  })

  test('leaving while it reads does not speak of a charge', async () => {
    api.draft = () => new Promise(() => {})
    const { user } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Tell it in your own words' }))
    fireEvent.change(screen.getByLabelText('What you have done'), {
      target: { value: 'word '.repeat(30) },
    })
    await user.click(button('Write my resume'))
    await user.click(postings())

    expect(
      leaving('The model is already reading, and your graphics card suffers either way.'),
    ).toBeDefined()
  })

  test('leaving the review does not say that it was paid', async () => {
    const { user } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Tell it in your own words' }))
    fireEvent.change(screen.getByLabelText('What you have done'), {
      target: { value: 'word '.repeat(30) },
    })
    await user.click(button('Write my resume'))
    await waitFor(() => expect(step()).toBe('Profile'))
    await user.click(postings())

    expect(
      leaving(
        'The model already read your resume. Leaving loses what it read, and what you corrected.',
      ),
    ).toBeDefined()
  })
})

describe('a resume in PDF', () => {
  const pdf = (name = 'resume.pdf') => new File(['%PDF'], name, { type: 'application/pdf' })
  const LINE = "Text only. Scans are photographs, and I don't read photographs."

  async function open() {
    const { user, ...screens } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Import a PDF' }))
    // Not with a click: for jsdom, a required file is missing even with one chosen.
    const send = () => fireEvent.submit(button('Read my resume').form!)
    return { user, send, ...screens }
  }

  /** Choose one and send it, to an API that answers with an error. */
  async function refused(status: number, body: object) {
    api.draft = () => ({ status, body })
    const { user, send, ...screens } = await open()
    await user.upload(screen.getByLabelText('Your resume'), pdf())
    send()
    await screen.findByRole('alert')
    return { user, send, ...screens }
  }

  test('says where it goes before it is sent', async () => {
    await open()

    expect(await screen.findByText(/sent to claude-opus-5-5/)).toBeDefined()
    expect(screen.getByText(/your name, email and phone/)).toBeDefined()
    expect(says()).toBe(LINE)
    expect(api.saves).toEqual([])
  })

  test('is read by the model, and then reviewed', async () => {
    const { user, send } = await open()

    expect(screen.getByText('No file chosen')).toBeDefined()
    await user.upload(screen.getByLabelText('Your resume'), pdf())
    expect(screen.getByText('resume.pdf, 1 KB')).toBeDefined()
    send()

    await waitFor(() => expect(step()).toBe('Profile'))
    expect(field('Full name').value).toBe('Ada Example')
    expect(api.saves).toEqual([{ request: 'POST /api/facts/import', body: 'resume.pdf' }])
  })

  test('cannot be read without choosing one', async () => {
    const { user } = await open()

    await user.click(button('Read my resume'))

    expect(api.saves).toEqual([])
  })

  test('that is a scan gets a telegram, and another one can be tried', async () => {
    const detail = 'the PDF cannot be read: it has no text, so it is probably a scan'
    const answer = api.draft
    const { user, send } = await refused(422, { detail, code: 'no_text' })

    // Plain on the sheet; the characters have their say around it.
    expect(screen.getByRole('alert').textContent).toBe(
      'The PDF cannot be read: it has no text, so it is probably a scan.',
    )
    expect(says()).toBe(
      'That one is a photograph. Export it as text, or tell me in your own words. Nothing was charged.',
    )
    expect(evaluator()).toBe('File has no text.')
    const telegram = within(screen.getByRole('region', { name: 'Telegram from the evaluator' }))
    expect(telegram.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'FILE RECEIVED STOP',
      'FILE IS A PHOTOGRAPH STOP',
      'OF A RESUME STOP',
      'RESULT UNCHANGED STOP',
    ])
    await user.upload(screen.getByLabelText('Your resume'), pdf('another.pdf'))
    expect(screen.queryByRole('region', { name: 'Telegram from the evaluator' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(evaluator()).toBe('No file received.')
    api.draft = answer
    send()

    await waitFor(() => expect(step()).toBe('Profile'))
  })

  test('with a refused key, the terminal says how to fix it', async () => {
    await refused(502, { detail: 'Anthropic refused ANTHROPIC_API_KEY', code: 'refused_key' })

    expect(within(terminal()).getByRole('alert').textContent).toBe(
      'Anthropic refused ANTHROPIC_API_KEY.',
    )
    expect(says()).toBe(
      'Check it in .env and run docker compose up -d again. Nothing was charged.',
    )
    expect(screen.queryByRole('region', { name: 'Telegram from the evaluator' })).toBeNull()
  })

  test('refused before the model is asked says that nothing was charged', async () => {
    await refused(422, { detail: 'the PDF is larger than 5 MB' })

    expect(within(terminal()).getByRole('alert').textContent).toBe('The PDF is larger than 5 MB.')
    expect(says()).toBe('Nothing was charged.')
  })

  test('that the model could not read says so on the sheet, if it is long', async () => {
    const detail = 'the answer did not fit ImportedFacts, and it was not stored'
    await refused(502, { detail })

    expect(screen.getByRole('alert').textContent).toBe(`${sentence(detail)}.`)
    expect(within(terminal()).queryByRole('alert')).toBeNull()
    // It was asked: it may have cost something.
    expect(says()).toBe(LINE)
  })

  test('takes a while: it cannot be asked twice, and leaving asks first', async () => {
    let finish: () => void = () => {}
    const answer = api.draft
    api.draft = () =>
      new Promise((resolve) => {
        finish = () => resolve(answer())
      })
    const { user, send } = await open()
    await user.upload(screen.getByLabelText('Your resume'), pdf())
    send()

    expect(await screen.findByText(/can take a minute/)).toBeDefined()
    expect(says()).toBe('Reading. Under a minute. Your evaluator takes 0.4 s.')
    expect(button('Reading').disabled).toBe(true)
    expect(button('Back').disabled).toBe(true)
    await user.click(postings())
    expect(
      leaving('The model is already reading, and the call is charged either way.'),
    ).toBeDefined()
    expect(says()).toBe('Nothing is stored yet. Leave now and I forget every word of it.')
    await user.click(button('Keep editing'))
    act(() => finish())

    await waitFor(() => expect(step()).toBe('Profile'))
  })
})

describe('a resume told in their own words', () => {
  const LINE =
    "Write it like you're telling a friend, in a hurry. I'll make it sound like you planned it."

  async function open() {
    const { user, ...screens } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Tell it in your own words' }))
    return { user, ...screens }
  }

  test('says what to tell, with an example, and where it goes', async () => {
    await open()

    const guide = within(screen.getByRole('list', { name: 'For each job or project, say:' }))
    expect(guide.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'what you did',
      'with which technologies',
      'what changed: a number, a time, how many people use it',
      'from when to when, with the months',
    ])
    expect(screen.getByText(/I work at Acme/)).toBeDefined()
    expect(screen.getByText(/30 words at least/)).toBeDefined()
    expect(await screen.findByText(/sent to claude-opus-5-5/)).toBeDefined()
    expect(says()).toBe(LINE)
  })

  test('counts the words as the API does', async () => {
    const { user } = await open()

    expect(screen.getByText('0 of 30 words')).toBeDefined()
    await user.type(field('What you have done'), 'I fix  the billing,\nwith Python 3. ')
    expect(screen.getByText('7 of 30 words')).toBeDefined()
    await user.clear(field('What you have done'))
    await tell(user)

    expect(screen.getByText('35 words')).toBeDefined()
  })

  test('is worded by the model, and then reviewed', async () => {
    let finish: () => void = () => {}
    const answer = api.draft
    api.draft = () =>
      new Promise((resolve) => {
        finish = () => resolve(answer())
      })
    const { user } = await open()

    await tell(user)
    await user.click(button('Write my resume'))
    expect(says()).toBe('Writing. Under a minute. Your evaluator takes 0.4 s.')
    act(() => finish())

    await waitFor(() => expect(step()).toBe('Profile'))
    expect(api.saves).toEqual([{ request: 'POST /api/facts/import/text', body: { text: TOLD } }])
  })

  test('that is too short is not sent, and the terminal says why', async () => {
    const { user } = await open()
    await user.type(field('What you have done'), 'I fix the billing at Acme with Python.')

    await user.click(button('Write my resume'))

    expect(api.saves).toEqual([])
    expect(within(terminal()).getByRole('alert').textContent).toBe(
      'That is too little to write a resume from: 30 words or more.',
    )
    expect(says()).toBe('You wrote 8. A number or a date counts as a word. Nothing was charged.')
    expect(field('What you have done').getAttribute('aria-invalid')).toBe('true')
    await user.type(field('What you have done'), ' More')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(says()).toBe(LINE)
  })

  test('stays there if the model cannot use it, or if they look at the other ways', async () => {
    const detail = 'that is too long for a resume: 30,000 characters at most'
    api.draft = () => ({ status: 422, body: { detail } })
    const { user } = await open()
    await tell(user)
    await user.click(button('Write my resume'))

    expect((await screen.findByRole('alert')).textContent).toBe(`${sentence(detail)}.`)
    expect(says()).toBe('Nothing was charged.')
    expect(field('What you have done').value).toBe(TOLD)
    await user.click(button('Back'))
    expect(await welcome()).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(button('Tell it in your own words'))

    expect(field('What you have done').value).toBe(TOLD)
  })

  test('is not lost by leaving, from any step', async () => {
    const { user } = await open()
    await user.type(field('What you have done'), 'I fix the billing.')

    await user.click(postings())
    expect(leaving('You wrote 4 words, and nobody has read them yet.')).toBeDefined()
    expect(says()).toBe('Nothing is stored yet. Leave now and I forget every word of it.')
    await user.click(button('Keep editing'))
    expect(says()).toBe(LINE)
    await user.click(button('Back'))
    await user.click(postings())

    expect(leaving('You wrote 4 words, and nobody has read them yet.')).toBeDefined()
  })
})

describe('a resume written by hand', () => {
  function byHand() {
    const { user, ...screens } = renderScreen('/welcome')
    return { user, start: () => user.click(button('Fill it in by hand')), ...screens }
  }

  test('is written in steps, and stored whole at the end', async () => {
    const { user, start, currentAddress } = byHand()
    await start()

    expect(step()).toBe('Profile')
    await user.type(field('Full name'), 'Ada Example')
    await user.type(field('Headline'), 'Backend developer')
    await user.type(field('Location'), 'Lima, Peru')
    await user.type(field('Email'), 'ada@example.com')
    await user.selectOptions(screen.getByLabelText('Language you write it in'), 'English')
    await pressNext(user)

    expect(step()).toBe('Experience')
    await user.click(button('Add a job'))
    await user.type(field('Role'), 'Developer')
    await user.type(field('Company'), 'Acme')
    pick('Start', '2021-03')
    await user.click(screen.getByRole('checkbox', { name: 'I work here now' }))
    await user.click(button('Add a bullet'))
    await user.type(field('Bullet 1'), 'Built the billing service.')
    await pressNext(user)

    expect(step()).toBe('Projects')
    await pressNext(user)
    expect(step()).toBe('Education')
    await pressNext(user)
    expect(step()).toBe('Skills')
    await user.click(button('Add a group'))
    await user.type(field('Title of group 1'), 'Languages')
    await user.type(field('Skills of group 1'), 'Python, Go')
    await pressNext(user)
    expect(step()).toBe('Certifications')
    expect(api.saves).toEqual([])
    await user.click(button('Save my resume'))

    expect(api.saves).toEqual([
      {
        request: 'POST /api/facts/import/confirm',
        body: {
          profile: {
            full_name: 'Ada Example',
            headline: 'Backend developer',
            location: 'Lima, Peru',
            email: 'ada@example.com',
            phone: null,
            links: [],
            facts_language: 'en',
            summary: null,
          },
          experiences: [
            {
              role: 'Developer',
              company: 'Acme',
              location: null,
              start_date: '2021-03',
              end_date: null,
              stack: [],
              bullets: ['Built the billing service.'],
            },
          ],
          projects: [],
          education: [],
          skills: [
            { category: 'Languages', name: 'Python' },
            { category: 'Languages', name: 'Go' },
          ],
          certifications: [],
        },
      },
    ])
    await waitFor(() => expect(step()).toBe('What are you looking for?'))
    // Nothing is left to save, so it does not ask.
    await user.click(postings())
    expect(currentAddress()).toBe('/')
  })

  test('does not go on without what a step needs', async () => {
    const { user, start } = byHand()
    await start()

    await pressNext(user)

    expect(step()).toBe('Profile')
  })

  test('asks before leaving only once something is written', async () => {
    const { user, start, currentAddress } = byHand()
    await start()

    await user.type(field('Full name'), 'Ada')
    await user.click(postings())
    expect(leaving('None of the 6 forms is stored until you save the last one.')).toBeDefined()
    expect(says()).toBe('Nothing is stored yet. Leave now and I forget all 6 forms.')
    await user.click(button('Keep editing'))
    await user.clear(field('Full name'))
    await user.click(postings())

    expect(currentAddress()).toBe('/')
  })
})

describe('a resume that was imported', () => {
  test('comes filled in, with what it does not say left to fill', async () => {
    const job = importedJob({
      company: 'Globex',
      dates: '2019 – 2021',
      start_date: '',
      bullets: ['Kept the tools running.'],
    })
    const { next } = review({ facts: importedFacts({ experiences: [job] }) })

    expect(field('Full name').value).toBe('Ada Example')
    await next()

    expect(field('Company').value).toBe('Globex')
    expect(field('Bullet 1').value).toBe('Kept the tools running.')
    expect(screen.getByText('Dates as written: 2019 – 2021')).toBeDefined()
    expect(month('Start').value).toBe('')
    expect(screen.getByRole('checkbox', { name: 'I work here now' })).toHaveProperty(
      'checked',
      false,
    )
    // Both months have to be filled in.
    await next()
    expect(step()).toBe('Experience')
    pick('Start', '2019-01')
    pick('End', '2021-02')
    await next()
    expect(step()).toBe('Projects')
  })

  test('is stored as it came if nothing has to change', async () => {
    const { user, next } = review({
      facts: importedFacts({ projects: [importedProject({ name: 'Radar' })] }),
    })

    await next(5)
    await user.click(button('Save my resume'))

    const body = api.saves[0]?.body as { experiences: object[]; projects: object[] }
    // Without what was only for the review.
    expect(body.experiences).toEqual([
      {
        role: 'Developer',
        company: 'Acme',
        location: null,
        start_date: '2021-03',
        end_date: null,
        stack: ['Python'],
        bullets: ['Built the billing service.'],
      },
    ])
    expect(body.projects).toEqual([
      { name: 'Radar', kind: null, repo_url: null, live_url: null, stack: [], bullets: [] },
    ])
  })

  test('shows what the model asks about each job', async () => {
    const experiences = [
      importedJob({ company: 'Acme', questions: ['How many clients use it?'] }),
      importedJob({ company: 'Globex' }),
    ]
    const { next } = review({ facts: importedFacts({ experiences }) })
    await next()

    const [acme, globex] = screen.getAllByRole('group', { name: /^Job \d$/ })

    expect(within(acme!).getByText('How many clients use it?')).toBeDefined()
    expect(within(globex!).queryByText(/stronger/)).toBeNull()
  })

  test('marks what may not come from the user, until it is changed', async () => {
    const message = '40: not in what you wrote.'
    const { user, next } = review({
      facts: importedFacts({ experiences: [importedJob({ bullets: ['Cut costs by 40%.'] })] }),
      doubts: [{ text: 'Cut costs by 40%.', message }],
    })
    await next()
    const bullet = field('Bullet 1')

    expect(screen.getByText(message)).toBeDefined()
    expect(bullet.getAttribute('aria-describedby')).toBe(screen.getByText(message).id)
    await user.clear(bullet)
    await user.type(bullet, 'Cut costs.')

    expect(screen.queryByText(message)).toBeNull()
  })

  test('marks a technology in its list, and a company in its field', async () => {
    const { user, next } = review({
      facts: importedFacts({ experiences: [importedJob({ stack: ['Python', 'Docker'] })] }),
      doubts: [
        { text: 'Docker', message: 'Docker: not in the PDF.' },
        { text: 'Acme', message: 'Acme: not in the PDF.' },
      ],
    })
    await next()

    expect(screen.getByText('Acme: not in the PDF.')).toBeDefined()
    expect(screen.getByText('Docker: not in the PDF.')).toBeDefined()
    await user.clear(field(/^Technologies/))
    await user.type(field(/^Technologies/), 'Python')

    expect(screen.queryByText('Docker: not in the PDF.')).toBeNull()
  })

  test('can be saved with a mark: the user knows better', async () => {
    const { user, next, onSaved } = review({
      doubts: [{ text: 'Acme', message: 'Acme: not in the PDF.' }],
    })

    await next(5)
    await user.click(button('Save my resume'))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  test('is asked about before leaving, although nothing was changed', async () => {
    const { user } = review()

    await user.click(screen.getByRole('link', { name: 'Postings' }))

    const question = leaving(
      'The model was already paid to read your resume. Leaving loses what it read, and what you corrected.',
    )
    expect(document.activeElement).toBe(
      within(question).getByRole('button', { name: 'Keep editing' }),
    )
    expect(says()).toBe('Nothing is stored yet. Leave now and I forget all 6 forms.')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(says()).toBe('The headline is read first. Say what you do, not what you aspire to.')
  })
})

describe('the review, in the office', () => {
  const ADVICE = [
    'The headline is read first. Say what you do, not what you aspire to.',
    "One verb, one technology, one number. 'Helped with the API' does not survive the evaluator.",
    'Say who uses it, and how many. A project nobody uses still counts as 1 project.',
    'The degree and the date. The evaluator spends even less here. So can we.',
    "Anything you list here is something your resume may claim. List what you'd defend out loud.",
    'Last form. Add the address where each one can be checked, if it has one.',
  ]
  /** The step before, on record above this one: it is only seen. */
  const onRecord = () => screen.queryByTestId('on-record')?.textContent
  /** The stamp of the applicant, once it falls in its box: it is only seen. */
  const stamped = () =>
    within(screen.getByTestId('stamp-box')).queryByRole('img', {
      hidden: true,
      name: 'Stamp: on record',
    })

  afterEach(() => vi.unstubAllGlobals())

  test('has advice at each step, and the evaluator finds the file incomplete', async () => {
    const { next } = review()

    for (const advice of ADVICE.slice(0, -1)) {
      expect(says()).toBe(advice)
      expect(evaluator()).toBe('File incomplete.')
      await next()
    }
    expect(says()).toBe(ADVICE.at(-1))
  })

  test('each step done is on record above the next one', async () => {
    const { next } = review()

    expect(onRecord()).toBeUndefined()
    await next()
    expect(onRecord()).toBe('Profile')
    await next()
    expect(onRecord()).toBe('Experience')
  })

  test('Next stamps the sheet before going on, and cannot be pressed again meanwhile', async () => {
    pauses.stamp = 60_000
    const { user } = review()

    expect(stamped()).toBeNull()
    await user.click(button('Next'))

    expect(stamped()).not.toBeNull()
    expect(step()).toBe('Profile')
    expect(button('Next').disabled).toBe(true)
  })

  test('with reduced motion, the stamp is not watched as it falls', async () => {
    pauses.stamp = 60_000
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const { next } = review()

    await next()

    expect(step()).toBe('Experience')
  })

  test('is saved in one go, and the terminal says that it is fast', async () => {
    let stored = () => {}
    api.beforeSaving = () =>
      new Promise<void>((resolve) => {
        stored = resolve
      })
    const { user, next } = review()
    await next(5)

    await user.click(button('Save my resume'))

    expect(says()).toBe('Saving 6 forms as 1 file. This part is fast.')
    expect(button('Saving').disabled).toBe(true)
    await act(async () => stored())
  })

  test('saved, the terminal and the evaluator say so before going on', async () => {
    pauses.saved = 60_000
    const { user, next, onSaved } = review()
    await next(5)

    await user.click(button('Save my resume'))

    await waitFor(() =>
      expect(says()).toBe('Saved. Your file now exists. The evaluator has been informed.'),
    )
    expect(evaluator()).toBe('File received.')
    expect(stamped()).not.toBeNull()
    expect(onSaved).not.toHaveBeenCalled()
  })

  test('each job is a sheet of its own, that can be moved and removed', async () => {
    const experiences = [importedJob({ company: 'Acme' }), importedJob({ company: 'Globex' })]
    const { user, next } = review({ facts: importedFacts({ experiences }) })
    await next()

    await user.click(button('Move job 2 up'))
    const companies = screen.getAllByRole<HTMLInputElement>('textbox', { name: 'Company' })
    expect(companies.map(({ value }) => value)).toEqual(['Globex', 'Acme'])
    await user.click(button('Remove job 1'))
    expect(screen.getAllByRole('group', { name: /^Job \d$/ })).toHaveLength(1)
    await user.click(button('Add a job'))

    expect(screen.getAllByRole('group', { name: /^Job \d$/ })).toHaveLength(2)
    expect(document.activeElement).toBe(screen.getAllByRole('textbox', { name: 'Role' })[1])
  })
})

describe('the steps', () => {
  test('lay the duct, which says how much is done', async () => {
    pauses.saved = 60_000
    const { user, next } = review()

    for (const done of ['0% done', '14% done', '29% done', '43% done', '57% done']) {
      expect(duct()).toBe(done)
      await next()
    }
    expect(duct()).toBe('71% done')
    await user.click(button('Back'))
    expect(duct()).toBe('57% done')
    await next()
    await user.click(button('Save my resume'))

    // The search is what is left.
    await waitFor(() => expect(duct()).toBe('86% done'))
  })

  test('keep what was written when going back', async () => {
    const { user, next } = review()

    await user.clear(field('Full name'))
    await user.type(field('Full name'), 'Ada Lovelace')
    await next()
    await user.click(button('Back'))

    expect(step()).toBe('Profile')
    expect(field('Full name').value).toBe('Ada Lovelace')
  })

  test('say which one it is, and the first has none before', async () => {
    const { next } = review()

    expect(screen.getByText('Step 1 of 6')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    await next()

    expect(screen.getByText('Step 2 of 6')).toBeDefined()
    // Whoever uses a keyboard or a screen reader starts at the new step.
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }))
  })

  test('need a job or a project to go on', async () => {
    const { user, next } = review()
    const message = 'Add a job or a project: a resume needs something you did.'
    await next()
    await user.click(button('Remove job 1'))
    await next()

    expect(step()).toBe('Projects')
    expect(screen.queryByRole('alert')).toBeNull()
    await next()
    expect(step()).toBe('Projects')
    expect(screen.getByRole('alert').textContent).toBe(message)
    expect(says()).toBe('One job or one project. I can word almost anything, but not nothing.')
    await user.click(button('Add a project'))
    expect(screen.queryByRole('alert')).toBeNull()
    await user.type(field('Name'), 'Radar')
    await next()

    expect(step()).toBe('Education')
  })
})

describe('when it cannot be saved', () => {
  const wrong = refusal(
    { loc: ['body', 'experiences', 1, 'role'], type: 'string_too_short', msg: 'too short' },
    { loc: ['body', 'profile', 'email'], type: 'string_pattern_mismatch', msg: 'no match' },
  )

  test('it leads to the steps with something to change, and to the field', async () => {
    const experiences = [importedJob(), importedJob({ company: 'Globex' })]
    const { user, next } = review({ facts: importedFacts({ experiences }) })
    api.beforeSaving = () => wrong
    await next(5)
    await user.click(button('Save my resume'))

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. Fields to change: 2')
    expect(says()).toBe('Not saved yet. Fields to change: 2. I kept the rest.')
    expect(button('Profile (1)')).toBeDefined()
    await user.click(button('Experience (1)'))

    expect(step()).toBe('Experience')
    const [first, second] = screen.getAllByRole('textbox', { name: 'Role' })
    expect(first!.getAttribute('aria-invalid')).toBeNull()
    expect(second!.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Required')).toBeDefined()
    await user.type(second!, ' lead')
    expect(screen.queryByText('Required')).toBeNull()
  })

  test('it says why, and keeps everything', async () => {
    const { user, next, onSaved } = review()
    const detail = 'you already have a resume: edit it instead'
    api.beforeSaving = () => ({ status: 409, body: { detail } })
    await next(5)
    await user.click(button('Save my resume'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Not saved. You already have a resume: edit it instead',
    )
    expect(says()).toBe('Not saved yet. I kept the rest.')
    expect(onSaved).not.toHaveBeenCalled()
    api.beforeSaving = () => {}
    await user.click(button('Save my resume'))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })
})

describe('what they are looking for', () => {
  /** Through the welcome until the resume is stored, as a model read it. */
  async function saveResume() {
    const { user, ...screens } = renderScreen('/welcome')
    await user.click(button('Tell it in your own words'))
    await tell(user)
    await user.click(button('Write my resume'))
    await waitFor(() => expect(step()).toBe('Profile'))
    await pressNext(user, 5)
    await user.click(button('Save my resume'))
    return { user, ...screens }
  }
  const asked = () => screen.findByRole('heading', { level: 2, name: 'What are you looking for?' })
  const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })
  const country = () => screen.getByRole('combobox', { name: /^Country/ })
  const chosen = () =>
    screen.getByRole<HTMLSelectElement>('combobox', { name: 'Profile' }).selectedOptions[0]?.text
  const sent = () => api.saves.map(({ request }) => request)
  const pressed = (name: string) => button(name).getAttribute('aria-pressed')
  const CONFIRM = 'POST /api/facts/import/confirm'
  const CREATE = 'POST /api/search-profiles'

  beforeEach(() => {
    api.jobs = [posting({ id: 1, title: 'One' }), posting({ id: 2, title: 'Two' })]
    api.shownBy = { 2: [1] }
  })

  test('is asked once the resume is stored, and is what the list opens with', async () => {
    api.suggestions = () => ({
      body: suggestions({
        titles: ['Billing developer'],
        roles: [
          { name: 'Backend', marked: true, words: ['backend', 'back-end'] },
          { name: 'QA', marked: false, words: ['QA', 'tester'] },
        ],
        technologies: ['Python'],
      }),
    })
    const { user, currentAddress } = await saveResume()
    await asked()
    expect(sent()).toContain(CONFIRM)
    expect(field('Name').value).toBe('My search')
    // What the resume says comes marked; technologies let in too much.
    expect(pressed('Billing developer')).toBe('true')
    expect(pressed('Backend, 2 spellings')).toBe('true')
    expect(pressed('QA, 2 spellings')).toBe('false')
    expect(pressed('Python')).toBe('false')

    await user.click(button('Python'))
    await user.click(box('Junior'))
    await user.selectOptions(country(), 'Peru')
    await user.click(box('Latin America'))
    await user.click(box('English'))
    await user.type(screen.getByRole('textbox', { name: /^Titles in fields/ }), 'devops')
    await user.type(screen.getByRole('spinbutton', { name: /^Technologies in your/ }), '40')
    await user.click(button('Save'))

    await user.click(await screen.findByRole('link', { name: 'Open it now' }))
    await waitFor(() => expect(currentAddress()).toBe('/'))
    expect(api.saves.at(-1)).toEqual({
      request: CREATE,
      body: {
        name: 'My search',
        include_keywords: ['Billing developer', 'Python', 'back-end', 'backend'],
        exclude_keywords: [],
        exclude_seniority: [],
        seniority_levels: ['junior'],
        languages: ['en'],
        max_age_days: 60,
        source_slugs: null,
        country: 'PE',
        regions: ['latam'],
        beginner_keywords: ['devops'],
        min_tech_match: 40,
        is_default: true,
      },
    })
    await waitFor(() => expect(chosen()).toBe('My search'))
    expect(await screen.findByRole('link', { name: /One/ })).toBeDefined()
    expect(screen.queryByRole('link', { name: /Two/ })).toBeNull()
    // The one that shows everything is still there.
    expect(api.profiles.map(({ name, is_default }) => [name, is_default])).toEqual([
      ['All postings', false],
      ['My search', true],
    ])
  })

  test('starts at the new step, for whoever uses a keyboard or a screen reader', async () => {
    await saveResume()
    const title = await asked()

    expect(document.activeElement).toBe(title)
  })

  test('is only the essential: the rest is in the profile, next to the list', async () => {
    await saveResume()
    await asked()

    expect(screen.queryByRole('group', { name: 'Sources' })).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: /^Days since/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /^Open Job Radar/ })).toBeNull()
  })

  test('can be skipped, and nothing is stored', async () => {
    const { user, currentAddress } = await saveResume()
    await asked()

    await user.click(screen.getByRole('link', { name: 'Skip for now' }))

    expect(currentAddress()).toBe('/')
    expect(sent()).not.toContain(CREATE)
    expect(api.profiles).toEqual([profile(1, 'All postings', true)])
  })

  test('asks before leaving only once something is written', async () => {
    const { user, currentAddress } = await saveResume()
    await asked()
    await user.click(box('Junior'))

    await user.click(screen.getByRole('link', { name: 'Skip for now' }))
    expect(
      leaving(
        'The words and the rest of this search are stored only when you save it. Your resume stays.',
      ),
    ).toBeDefined()
    expect(says()).toBe('Your resume is saved. This search is not. Leave now and I forget it.')
    await user.click(button('Keep editing'))
    await user.click(box('Junior'))
    await user.click(screen.getByRole('link', { name: 'Skip for now' }))

    expect(currentAddress()).toBe('/')
  })

  test.each([
    [
      'in a profile of their own',
      [profile(1, 'All'), profile(2, 'Mine', true, { regions: ['latam'] })],
    ],
    [
      'in one that is not the default',
      [profile(1, 'All', true), profile(2, 'Mine', false, { country: 'PE' })],
    ],
    ['in the one there was', [profile(1, 'All postings', true, { include_keywords: ['go'] })]],
  ])('is not asked again to who said it: %s', async (_, profiles) => {
    api.profiles = profiles
    const { currentAddress } = await saveResume()

    await waitFor(() => expect(currentAddress()).toBe('/'))
    expect(sent().at(-1)).toBe(CONFIRM)
    // Leaving the review does not ask: everything in it is stored.
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  test('is asked to who only changed the days or the name', async () => {
    api.profiles = [profile(1, 'Everything', true, { max_age_days: 30, languages: [] })]
    await saveResume()

    expect(await asked()).toBeDefined()
  })

  test('is not asked if the profiles cannot be read', async () => {
    const answer = fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
      input === '/api/search-profiles'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : answer(input, init),
    )
    const { currentAddress } = await saveResume()

    await waitFor(() => expect(currentAddress()).toBe('/'))
    expect(sent().at(-1)).toBe(CONFIRM)
  })

  test('stays on screen if it cannot be stored, with the resume already stored', async () => {
    const { user, currentAddress } = await saveResume()
    await asked()
    await user.type(field('Any other word'), 'python{Enter}')
    api.beforeSaving = () => ({ status: 500, body: {} })

    await user.click(button('Save'))

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. The API answered 500')
    expect(screen.getByRole('button', { name: 'Remove python' })).toBeDefined()
    expect(api.facts.profile).not.toBeNull()
    api.beforeSaving = () => {}
    await user.click(button('Save'))

    await user.click(await screen.findByRole('link', { name: 'Open it now' }))
    await waitFor(() => expect(currentAddress()).toBe('/'))
    expect(sent().filter((request) => request === CONFIRM)).toHaveLength(1)
    expect(api.profiles).toHaveLength(2)
  })

  test('is asked in the office, with the way out still on the wall', async () => {
    await saveResume()
    await asked()

    expect(screen.getByText('Resume saved. One search to go.')).toBeDefined()
    expect(evaluator()).toBe('File evaluated in 0.4 seconds.')
    expect(duct()).toBe('86% done')
    expect(
      screen.getByRole('link', {
        name: 'Skip for now',
        description: 'Your resume stays saved. You will see every posting.',
      }),
    ).toBeDefined()
  })

  test('the terminal says what the count means', async () => {
    api.suggestions = () => ({
      body: suggestions({
        roles: [
          { name: 'Backend', marked: true, words: ['backend', 'back-end'] },
          { name: 'QA', marked: false, words: ['QA', 'tester'] },
        ],
      }),
    })
    api.preview = () => ({ body: { matching: 283, total: 912 } })
    const { user } = await saveResume()
    await asked()
    const counted = (count: number, line: string) => {
      api.preview = () => ({ body: { matching: count, total: 912 } })
      return waitFor(() => expect(says()).toBe(line))
    }

    await waitFor(() =>
      expect(says()).toBe(
        "The filter reads 'backend' and 'back-end' as different words. I added both. This is the part I'm for.",
      ),
    )
    let said = counted(0, 'Zero. The filter is exact. Check the spellings.')
    await user.click(button('Backend, 2 spellings'))
    await said
    said = counted(12, '12 of 912. Few, and you can read them all. For more, add a spelling.')
    await user.click(button('QA, 2 spellings'))
    await said
    said = counted(600, '600 of 912. The evaluator has seen all of them.')
    await user.click(button('Backend, 2 spellings'))
    await said
    said = counted(300, 'One of these words is enough. Every spelling counts as a different word.')
    await user.click(button('Backend, 2 spellings'))
    await said
  })

  test('saved, it says so and waits: the list opens with it', async () => {
    api.preview = () => ({ body: { matching: 1, total: 2 } })
    const { user, currentAddress } = await saveResume()
    await asked()

    await user.click(button('Save'))

    const title = await screen.findByRole('heading', { level: 2, name: 'Your search is saved' })
    expect(document.activeElement).toBe(title)
    expect(screen.getByText('Job Radar opens with My search: 1 of 2 postings match.')).toBeDefined()
    expect(screen.getByText('Resume saved. Search saved.')).toBeDefined()
    expect(duct()).toBe('100% done')
    expect(says()).toBe("File opened. Go. I'll be here, as usual.")
    expect(evaluator()).toBe('Result: rejected.')
    expect(screen.queryByRole('link', { name: 'Skip for now' })).toBeNull()
    expect(currentAddress()).toBe('/welcome')
    await user.click(screen.getByRole('link', { name: 'Open it now' }))

    expect(currentAddress()).toBe('/')
  })
})

describe('the postings', () => {
  /** What the count says, once it says it: its number is apart, larger. */
  const counted = (text: string) =>
    waitFor(() => expect(screen.getByTestId('count').textContent).toBe(text))
  const SYNC = 'POST /api/sync'
  const synced = () => api.requests.filter((request) => request === SYNC)

  test('are fetched when the review starts, if they never were', async () => {
    api.runs = []
    const { user } = renderScreen('/welcome')

    await user.click(await screen.findByRole('button', { name: 'Fill it in by hand' }))

    await waitFor(() => expect(synced()).toEqual([SYNC]))
  })

  test('are not fetched again if they were once', async () => {
    const { user } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Fill it in by hand' }))

    await waitFor(() => expect(step()).toBe('Profile'))

    expect(synced()).toEqual([])
  })

  /** Through the welcome until the search, with a resume a model wrote. */
  async function toTheSearch() {
    const { user } = renderScreen('/welcome')
    await user.click(await screen.findByRole('button', { name: 'Tell it in your own words' }))
    await tell(user)
    await user.click(button('Write my resume'))
    await waitFor(() => expect(step()).toBe('Profile'))
    await pressNext(user, 5)
    await user.click(button('Save my resume'))
    return { user }
  }

  test('are being fetched, the count says, until they are', async () => {
    api.runs = []
    let fetched = () => {}
    api.sync = () =>
      new Promise((answer) => {
        fetched = () => answer({ body: api.summary() })
      })
    api.preview = () => ({ body: { matching: 0, total: 0 } })
    await toTheSearch()

    expect(await screen.findByText('Fetching postings')).toBeDefined()
    expect(says()).toBe('Fetching postings. The first time, the sources take a few seconds.')
    api.preview = () => ({ body: { matching: 1, total: 2 } })
    await act(async () => fetched())

    await counted('1 of 2 postings match')
  })

  test('that could not be fetched say why, and can be asked for again', async () => {
    api.runs = []
    api.sync = () => {
      api.runs = [run('getonboard', { status: 'failed', error: 'it did not answer' })]
      return { body: api.summary() }
    }
    api.preview = () => ({ body: { matching: 0, total: 0 } })
    const { user } = await toTheSearch()

    expect(await screen.findByText('No postings yet.')).toBeDefined()
    expect(await screen.findByText('Get on Board failed: it did not answer')).toBeDefined()
    expect(says()).toBe('No postings to count yet. Check sources asks for them again.')
    await user.click(button('Check sources'))

    await waitFor(() => expect(synced()).toHaveLength(2))
  })
})
