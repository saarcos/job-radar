import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { test as base, expect, openTab, posting } from '../../../e2e/fixtures.ts'

export { expect, openTab, posting }

/**
 * Prepare a posting: have its source say where applicants may be, and start its
 * description with a text. Only to set the scene: the sources of the testbed say
 * nothing of places, and nothing on the screen can change what a source said.
 *
 * @param number As in posting().
 * @param where 'worldwide', or the codes of some countries.
 */
export function hiresIn(number: number, where: 'worldwide' | string[], text = '') {
  const [regions, countries] = where === 'worldwide' ? [['worldwide'], []] : [[], where]
  const query = `
    UPDATE job_postings
    SET eligible_regions = :'regions', eligible_countries = :'countries',
        description_md = :'text' || description_md
    WHERE company = :'company'`
  const values = {
    regions: `{${regions}}`,
    countries: `{${countries}}`,
    text: text && `${text}\n\n`,
    company: `Example ${number}`,
  }
  const answer = execFileSync(
    'docker',
    [
      'exec', '-i', process.env.VERIFY_DB!,
      'psql', '-U', 'jobradar', '-d', 'jobradar_testbed_test', '-v', 'ON_ERROR_STOP=1',
      ...Object.entries(values).flatMap(([name, value]) => ['-v', `${name}=${value}`]),
    ],
    // From its input: psql only replaces the values in what it reads, not in -c.
    { input: query, encoding: 'utf8' },
  )
  expect(answer.trim(), `Example ${number} is prepared`).toBe('UPDATE 1')
}

type Proof = {
  /** What is on the screen now: a picture, and its text and roles. */
  screen: (name: string) => Promise<void>
  /** What the API answers now, which is what was stored. Returns it, to check it. */
  stored: (name: string, address: string) => Promise<any>
  /** Any other file the journey leads to, such as a PDF. */
  file: (name: string, content: Buffer) => Promise<void>
}

/**
 * As the test of e2e/: each journey starts with 20 new postings and a resume.
 * With `proof`, what it saw is kept in order, in a folder of its own.
 */
export const test = base.extend<{ proof: Proof }>({
  proof: async ({ page, request }, use, { title }) => {
    const folder = join(process.env.VERIFY_EVIDENCE!, title.replace(/[^\w-]+/g, '-'))
    await mkdir(folder, { recursive: true })
    let count = 0
    const path = (name: string) => join(folder, `${String(++count).padStart(2, '0')}-${name}`)

    await use({
      screen: async (name) => {
        const at = path(name)
        await writeFile(`${at}.aria.yaml`, await page.locator('body').ariaSnapshot())
        await page.screenshot({ path: `${at}.png` })
      },
      stored: async (name, address) => {
        const response = await request.get(address)
        expect(response.ok(), `GET ${address}`).toBe(true)
        const body = await response.json()
        await writeFile(`${path(name)}.json`, JSON.stringify({ address, body }, null, 2))
        return body
      },
      file: (name, content) => writeFile(path(name), content),
    })
  },
})
