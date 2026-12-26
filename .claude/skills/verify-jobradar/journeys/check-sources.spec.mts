import { expect, test } from '../harness.mts'

test('check-sources', async ({ page, context, proof }) => {
  const list = page.getByRole('list', { name: 'Postings' }).getByRole('listitem')

  await test.step('check: the new postings are listed', async () => {
    await page.goto('/')
    await expect(page.getByText('Never checked.')).toBeVisible()
    await expect(list).toHaveCount(20)
    await page.getByRole('button', { name: 'Check sources' }).click()
    await expect(page.getByRole('button', { name: 'Checking' })).toBeDisabled()
    await proof.screen('checking')
  })

  await test.step('second tab: it is told no while the first one checks', async () => {
    const other = await context.newPage()
    await other.goto('/')
    await other.getByRole('button', { name: 'Check sources' }).click()
    await expect(other.getByText('A sync is already running')).toBeVisible()
    await other.close()
  })

  await test.step('result: how many, and they are there', async () => {
    await expect(page.getByText('Last checked just now: 3 new, 0 closed.')).toBeVisible()
    await expect(list).toHaveCount(23)
    await expect(list.filter({ hasText: 'Synced Example' })).toHaveCount(3)
    await proof.screen('checked')
    const runs = await proof.stored('runs', '/api/sync/runs')
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({ source: 'getonboard', status: 'ok' })
  })

  await test.step('again: nothing is added twice', async () => {
    await page.getByRole('button', { name: 'Check sources' }).click()
    await expect(page.getByText('Last checked just now: 0 new, 0 closed.')).toBeVisible()
    await expect(list).toHaveCount(23)
    await proof.screen('checked-again')
  })
})
