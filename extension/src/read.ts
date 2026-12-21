import type { components } from '../../web/src/api/schema'

/** A posting as POST /api/jobs/linkedin takes it, with every field. */
export type Posting = Required<components['schemas']['LinkedInPostingIn']>

/** The posting, or the first thing of it that is not in the page. */
export type Reading =
  | { posting: Posting }
  | { missing: 'posting' | 'title' | 'company' | 'description' }

/**
 * Read the posting that is open on LinkedIn: in a page of its own, or next to
 * the results of a search.
 *
 * Chrome runs this inside the page, and to do so it sends its source code: it
 * cannot use anything from outside its own body, not even a constant above.
 *
 * The class names are generated and change with each release, so nothing here
 * looks at them. When LinkedIn changes and this fails, save the new page as a
 * fixture and start from there.
 */
export function readPosting(doc: Document = document, href: string = location.href): Reading {
  // The page is in the language of the user's account.
  const WORKPLACES: Record<string, string> = {
    remote: 'Remote',
    remoto: 'Remote',
    'en remoto': 'Remote',
    hybrid: 'Hybrid',
    híbrido: 'Hybrid',
    'on-site': 'On-site',
    presencial: 'On-site',
  }
  const textOf = (node: Node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim()
  const isAfter = (node: Node, other: Node) =>
    (other.compareDocumentPosition(node) & other.DOCUMENT_POSITION_FOLLOWING) !== 0

  const url = new URL(href)
  const id =
    /^\/jobs\/view\/(?:.*-)?(\d+)\/?$/.exec(url.pathname)?.[1] ??
    url.searchParams.get('currentJobId') ??
    ''
  if (
    url.origin !== 'https://www.linkedin.com' ||
    !url.pathname.startsWith('/jobs/') ||
    !/^\d+$/.test(id)
  ) {
    return { missing: 'posting' }
  }

  // Parts of a posting have an id that ends in its own. The address changes
  // before the page does: with none of them, this is still the posting before.
  const part = doc.querySelector(`[id^="Job"][id$="_${id}"]`)
  // Next to the results of a search it has a screen of its own; alone, it does not.
  const panel = part?.closest('[data-sdui-screen], main')
  if (!panel) return { missing: 'title' }

  // The text about the company is in a box like this one.
  const box = [...panel.querySelectorAll('[data-testid="expandable-text-box"]')].find(
    (one) => !one.closest('[id^="JobDetails_AboutTheCompany"]'),
  )
  if (!box) return { missing: 'description' }

  const company = [...panel.querySelectorAll('a[href*="/company/"]')].find(
    (link) => textOf(link) !== '' && isAfter(box, link),
  )
  if (!company) return { missing: 'company' }

  // Under the company: the title, and then "Ecuador · 21 hours ago · 3 people
  // clicked apply", where each dot is on its own between two labels.
  const isInHeading = (node: Node) =>
    isAfter(node, company) && !company.contains(node) && isAfter(box, node)
  const isPlace = (line: Node) => [...line.childNodes].some((one) => textOf(one) === '·')
  const lines = [...panel.querySelectorAll('p')].filter(
    (line) => isInHeading(line) && textOf(line) !== '',
  )
  const [title] = lines
  if (!title || isPlace(title)) return { missing: 'title' }
  const place = [...(lines.find(isPlace)?.childNodes ?? [])].map(textOf).find((one) => one !== '')
  const workplace = [...panel.querySelectorAll('a, button, span')]
    .filter(isInHeading)
    .map((label) => WORKPLACES[textOf(label).toLowerCase()])
    .find((known) => known !== undefined)

  const description = box.cloneNode(true) as Element
  // The button is "… more". Of the tags, only which ones they are matters.
  for (const extra of description.querySelectorAll('button, svg, img, script, style')) {
    extra.remove()
  }
  for (const element of description.querySelectorAll('*')) {
    for (const name of element.getAttributeNames()) element.removeAttribute(name)
  }
  if (textOf(description) === '') return { missing: 'description' }

  return {
    posting: {
      job_id: id,
      title: textOf(title),
      company: textOf(company),
      location: place === undefined || place === '·' ? null : place,
      workplace_type: workplace ?? null,
      description_html: description.innerHTML.trim(),
    },
  }
}
