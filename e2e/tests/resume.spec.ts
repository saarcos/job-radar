import { readFile } from 'node:fs/promises'

import { expect, posting, test } from '../fixtures.ts'

// The model of the testbed is a fake: it takes 3 seconds, and adds to the first
// bullet that it ran on Kubernetes, which the resume of the testbed does not say.
const WRITTEN = { timeout: 15_000 }

test('an adapted resume says what the model made up, and is downloaded', async ({ page }) => {
  await page.goto('/')
  await posting(page, 0).click()
  await page.getByRole('button', { name: 'Adapt resume' }).click()
  await expect(page).toHaveURL(/\/resume-versions\/\d+$/, WRITTEN)

  const invented = page.getByRole('list', { name: 'It says what your facts do not' })
  await expect(invented.getByRole('listitem')).toHaveCount(1)
  await expect(invented).toContainText('Kubernetes')

  // Asked for before the click: it could start before anyone waits for it.
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download PDF' }).click()
  const file = await readFile(await (await downloading).path())
  expect(file.subarray(0, 5).toString()).toBe('%PDF-')
})

test('reloading while a resume is written does not pay for another', async ({ page, request }) => {
  await page.goto('/')
  await posting(page, 0).click()
  await page.getByRole('button', { name: 'Adapt resume' }).click()
  await expect(page.getByRole('button', { name: 'Writing' })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Adapt resume' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'A resume for this posting is already being written',
  )

  // The first one goes on without its page, and is there in the end.
  await expect(async () => {
    await page.reload()
    await expect(page.getByRole('link', { name: 'Open resume' })).toBeVisible({ timeout: 1000 })
  }).toPass(WRITTEN)
  // What was paid is not on this screen: it is asked to the API.
  const spend = await (await request.get('/api/spend')).json()
  expect(spend.calls).toBe(1)
})
