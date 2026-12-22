import { expect, test } from '../fixtures.ts'

test('a second tab cannot check the sources while the first one does', async ({
  page,
  context,
  request,
}) => {
  const other = await context.newPage()
  await page.goto('/')
  await other.goto('/')

  // One after the other, so that who is told no is always the same. Both in the
  // same instant is for JMeter: perf/plans/races.jmx.
  await page.getByRole('button', { name: 'Check sources' }).click()
  await expect(page.getByRole('button', { name: 'Checking' })).toBeVisible()
  await other.getByRole('button', { name: 'Check sources' }).click()

  await expect(other.getByText('A sync is already running')).toBeVisible()
  await expect(page.getByText('Last checked just now: 3 new, 0 closed.')).toBeVisible()
  const runs = await (await request.get('/api/sync/runs')).json()
  expect(runs).toHaveLength(1)
})
