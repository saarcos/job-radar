import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { describe, expect, test } from 'vitest'

import { readPosting } from './read.ts'

const SEARCH =
  'https://www.linkedin.com/jobs/search-results/?currentJobId=4100000001&keywords=En%20remoto'

const VIEW = 'https://www.linkedin.com/jobs/view/4100000001/?alternateChannel=search'

/** The two places where a posting is open: the address, and the page saved from it. */
const PLACES = [
  ['next to the results of a search', SEARCH, 'linkedin_search.html'],
  ['on a page of its own', VIEW, 'linkedin_view.html'],
] as const

function load(file: string): Document {
  const html = readFileSync(new URL(`../tests/fixtures/${file}`, import.meta.url), 'utf8')
  return new JSDOM(html).window.document
}

const DESCRIPTION = '[data-testid="expandable-text-box"]'

describe.each(PLACES)('a posting %s', (_, address, file) => {
  const read = (page: Document) => readPosting(page, address)

  /** The page, once something is changed in it. */
  function pageWith(change: (page: Document) => void): Document {
    const page = load(file)
    change(page)
    return page
  }

  test('is read whole', () => {
    expect(read(load(file))).toEqual({
      posting: {
        job_id: '4100000001',
        title: 'Platform Engineer (Remote)',
        company: 'Example Agency',
        location: 'Ecuador',
        workplace_type: 'Remote',
        description_html:
          '<strong>About The Role<br><br></strong>You will build the internal tools of our team' +
          ' with Python &amp; TypeScript.<br><br><ul><li>Services that people use every day.</li>' +
          '<li>Integrations with Slack.<br><br></li></ul><strong>What You Bring<br><br></strong>' +
          'Two years building <a>production software</a>.',
      },
    })
  })

  test('leaves the page as it was', () => {
    const page = load(file)
    const before = page.body.innerHTML

    read(page)

    expect(page.body.innerHTML).toBe(before)
  })

  // Chrome sends its source code to the page, where nothing else of the file is.
  test('is read by the source code of the function alone', () => {
    const alone = new Function(`return ${readPosting.toString()}`)() as typeof readPosting

    expect(alone(load(file), address)).toEqual(read(load(file)))
  })

  test.each([
    ['Remote', 'Remote'],
    ['Hybrid', 'Hybrid'],
    ['Híbrido', 'Hybrid'],
    ['On-site', 'On-site'],
    ['Presencial', 'On-site'],
  ])('that says %s is %s', (says, workplace) => {
    const page = pageWith((page) => {
      const label = [...page.querySelectorAll('a span span')].find(
        (one) => one.textContent === 'En remoto',
      )
      if (label) label.textContent = says
    })

    expect(read(page)).toMatchObject({ posting: { workplace_type: workplace } })
  })

  test('can say neither where it is nor how', () => {
    const page = pageWith((page) => {
      for (const one of page.querySelectorAll('p, a')) {
        if (/hace 21 horas|^\s*En remoto\s*$/.test(one.textContent ?? '')) one.remove()
      }
    })

    expect(read(page)).toMatchObject({
      posting: { title: 'Platform Engineer (Remote)', location: null, workplace_type: null },
    })
  })

  test('can have dots in its title and in its place', () => {
    const page = pageWith((page) => {
      const [title, place] = [...page.querySelectorAll('p')].filter((line) =>
        /^\s*(Platform Engineer\s+\(Remote\)\s*$|Ecuador\s+·)/.test(line.textContent ?? ''),
      ).slice(-2)
      if (title) title.textContent = 'Backend · Payments'
      if (place?.firstElementChild) place.firstElementChild.textContent = 'Quito · Ecuador'
    })

    expect(read(page)).toMatchObject({
      posting: { title: 'Backend · Payments', location: 'Quito · Ecuador' },
    })
  })

  test('without its title is not given another line as one', () => {
    const page = pageWith((page) => {
      const title = [...page.querySelectorAll('p')].findLast((line) =>
        /^\s*Platform Engineer\s+\(Remote\)\s*$/.test(line.textContent ?? ''),
      )
      title?.remove()
    })

    expect(read(page)).toEqual({ missing: 'title' })
  })

  // Under the description there is another link to the company, or to any other.
  test('without its company over the title says so', () => {
    const page = pageWith((page) => page.querySelector('a[href*="/company/"]')?.remove())

    expect(read(page)).toEqual({ missing: 'company' })
  })

  // What says about the company is still there, and is not it.
  test('without its description says so', () => {
    const page = pageWith((page) => page.querySelector(DESCRIPTION)?.remove())

    expect(read(page)).toEqual({ missing: 'description' })
  })

  test('says that its description is missing while it loads', () => {
    const page = pageWith((page) => page.querySelector(DESCRIPTION)?.replaceChildren())

    expect(read(page)).toEqual({ missing: 'description' })
  })

  // The address changes first, and the page a moment later.
  test('is not read as the one in the address if it is another one', () => {
    const next = address.replace('4100000001', '4100000002')

    expect(readPosting(load(file), next)).toEqual({ missing: 'title' })
  })
})

describe('a page that is no posting', () => {
  test.each([
    'https://www.linkedin.com/feed/',
    'https://www.linkedin.com/feed/?currentJobId=4100000001',
    'https://www.linkedin.com/jobs/',
    'https://www.linkedin.com/jobs/search-results/?keywords=python',
    'https://www.linkedin.com/jobs/search-results/?currentJobId=mine',
    'https://www.linkedin.com.example.com/jobs/view/4100000001/',
  ])('is said to be so: %s', (address) => {
    expect(readPosting(load('linkedin_search.html'), address)).toEqual({ missing: 'posting' })
  })
})
