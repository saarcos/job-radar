import { expect, hiresIn, posting, test } from '../harness.mts'

// The fake model takes 3 seconds.
const READ = { timeout: 15_000 }
const WORK = 'Own what you build, from the first draft to its maintenance.'

test('summarize-posting', async ({ page, proof }) => {
  const summary = page.getByRole('region', { name: 'Summary' })
  const summarize = summary.getByRole('button', { name: 'Summarize' })

  await test.step('offer: nothing is asked until the user does', async () => {
    await page.goto('/')
    await posting(page, 0).click()
    await expect(summary.getByRole('status')).toHaveText(
      /^\d+ words\. I can read them for you, on your key\.$/,
    )
    expect((await proof.stored('before', '/api/spend')).calls).toBe(0)
    await proof.screen('offer')
  })

  await test.step('read: it goes on while another posting is open', async () => {
    await summarize.click()
    await expect(summary.getByRole('status')).toHaveText('Reading. Try to look busy.')
    await expect(summarize).toBeDisabled()
    await proof.screen('reading')
    await posting(page, 1).click()
    await expect(summarize).toBeEnabled()
    await posting(page, 0).click()
    await expect(summary).toContainText(WORK, READ)
    await expect(summary.getByRole('list', { name: 'It asks for' }).getByRole('listitem')).toHaveCount(2)
    await expect(summary.getByRole('list', { name: 'It comes with' })).toContainText('On-call one week out of six')
    await proof.screen('summary')
  })

  await test.step('keep: it is there after a reload, and no model is asked again', async () => {
    await page.reload()
    await expect(summary).toContainText(WORK)
    await expect(summarize).toBeHidden()
    expect((await proof.stored('posting', '/api/jobs/1')).summary.work).toBe(WORK)
    expect((await proof.stored('spend', '/api/spend')).calls).toBe(1)
  })

  await test.step('change: a summary of another text is gone', async () => {
    hiresIn(0, 'worldwide', 'The text is another.')
    await page.reload()
    await expect(summarize).toBeVisible()
    await expect(summary).not.toContainText(WORK)
    await proof.screen('changed')
  })

  await test.step('cost: the call is in Investment', async () => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Investment' }).click()
    await expect(page.getByRole('row', { name: /^Summaries/ })).toContainText('$0.01')
    await proof.screen('investment')
  })
})
