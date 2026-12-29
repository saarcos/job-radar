import { expect, hiresIn, openTab, posting, test } from '../harness.mts'

test('weak-match', async ({ page, proof }) => {
  // The resume has Python, FastAPI, PostgreSQL and pytest.
  hiresIn(7, 'worldwide', 'Ruby, Vue and Python. At least 5 years of experience.')
  hiresIn(8, 'worldwide', 'Ruby, Vue and Python. At least 1 year of experience.')

  const rows = page.getByRole('list', { name: 'Postings' }).getByRole('listitem')
  const fields = page.getByRole('textbox', { name: /^Titles in fields/ })
  const percentage = page.getByRole('spinbutton', { name: /^Technologies in your resume/ })
  const save = page.getByRole('button', { name: 'Save', exact: true })

  // The testbed has never checked its sources, and the list would only say that.
  const now = new Date().toISOString()
  const run = { id: 1, source: 'himalayas', started_at: now, finished_at: now, status: 'ok', fetched: 20, new: 20, error: null }
  await page.route('**/api/sync/runs*', (route) => route.fulfill({ json: [run] }))

  await test.step('off: nothing is apart, and the tab says how to change that', async () => {
    await page.goto('/')
    await expect(rows).toHaveCount(20)
    await openTab(page, 'Weak')
    await expect(page.getByText('Nothing is set apart yet.')).toBeVisible()
    await proof.screen('off')
  })

  await test.step('refused: a percentage of 0 is not stored', async () => {
    await page.getByRole('link', { name: 'Choose what goes here' }).click()
    await percentage.fill('0')
    await save.click()
    const [profile] = await proof.stored('not-stored', '/api/search-profiles')
    expect(profile.min_tech_match).toBeNull()
  })

  await test.step('ask: the list has as many as it said before saving', async () => {
    await percentage.fill('40')
    await fields.fill('data engineer, support')
    const count = page.getByTestId('count')
    await expect(count).toHaveText(/^1?\d of 20 postings match$/)
    await percentage.scrollIntoViewIfNeeded()
    await proof.screen('asked')
    await save.click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    const shown = await proof.stored('shown', '/api/jobs?profile_id=1')
    const weak = await proof.stored('weak', '/api/jobs?profile_id=1&apart=weak')
    await expect(count).toHaveText(`${shown.total} of 20 postings match`)
    await openTab(page, 'All')
    await expect(rows).toHaveCount(shown.total)
    expect(shown.total + weak.total).toBe(20)
    expect(shown.items.some((job: any) => /data engineer|support/i.test(job.title))).toBe(false)
  })

  await test.step('apart: few technologies, unless it takes beginners', async () => {
    await expect(posting(page, 8)).toBeVisible()
    await expect(posting(page, 7)).toBeHidden()
    await openTab(page, 'Weak')
    await expect(posting(page, 7)).toBeVisible()
    await expect(posting(page, 8)).toBeHidden()
    await proof.screen('weak-match')
  })

  await test.step('dismiss: from there it goes to Dismissed', async () => {
    await posting(page, 7).click()
    await expect(page.getByRole('article')).toContainText('Example 7')
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(posting(page, 7)).toBeHidden()
    await openTab(page, 'Dismissed')
    await expect(posting(page, 7)).toBeVisible()
    await proof.screen('dismissed')
  })

  await test.step('off again: every posting is back in the list', async () => {
    await page.getByRole('link', { name: 'Edit profile' }).click()
    await percentage.fill('')
    await fields.fill('')
    await save.click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await openTab(page, 'All')
    await expect(rows).toHaveCount(19)
    const { total } = await proof.stored('off-again', '/api/jobs?profile_id=1')
    expect(total, 'all but the dismissed one').toBe(19)
  })
})
