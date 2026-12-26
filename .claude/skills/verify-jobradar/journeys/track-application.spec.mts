import { expect, posting, test } from '../harness.mts'

test('track-application', async ({ page, request, proof }) => {
  // Through the API: writing it is what the journey adapt-resume is for.
  const written = await request.post('/api/jobs/1/resume', { data: { regenerate: false } })
  expect(written.ok()).toBe(true)
  const main = page.getByRole('navigation', { name: 'Main' })
  const application = page.getByRole('region', { name: 'Application' })

  await test.step('apply: it leaves the list, with the resume that was sent', async () => {
    await page.goto('/')
    await posting(page, 0).click()
    await application.getByRole('combobox', { name: 'Resume sent' }).selectOption('1')
    await page.getByRole('button', { name: 'Mark as applied' }).click()
    await expect(page.getByRole('button', { name: 'Marked as applied' })).toBeDisabled()
    await expect(posting(page, 1)).toBeVisible()
    await expect(posting(page, 0)).toBeHidden()
    await proof.screen('applied')
    const [stored] = await proof.stored('applied', '/api/applications')
    expect(stored).toMatchObject({ job_posting_id: 1, status: 'applied', resume_version_id: 1 })
  })

  await test.step('folder: it waits in Applications', async () => {
    await main.getByRole('link', { name: 'Applications' }).click()
    const waiting = page.getByRole('tabpanel', { name: 'Waiting' }).getByRole('listitem')
    await expect(waiting).toHaveCount(1)
    await expect(waiting).toContainText('Example 0')
    await proof.screen('waiting')
  })

  await test.step('sent resume: it can no longer be edited', async () => {
    await page.getByRole('link', { name: 'Version 1' }).click()
    await expect(page.getByText('You sent this resume, so it stays as it is.')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Headline' })).toBeDisabled()
    await proof.screen('closed-resume')
    await page.goBack()
  })

  await test.step('status: an interview is an answer, with its history', async () => {
    await page.getByRole('tabpanel', { name: 'Waiting' }).getByRole('heading').getByRole('link').click()
    await application.getByRole('combobox', { name: 'Status' }).selectOption({ label: 'Interview' })
    await application.getByRole('textbox', { name: 'Notes' }).fill('Call on Monday')
    await application.getByRole('button', { name: 'Save' }).click()
    await expect(application.getByRole('status')).toHaveText('Saved')
    await expect(application.getByRole('list', { name: 'History' }).getByRole('listitem')).toHaveCount(2)
    await proof.screen('interview')
    expect((await proof.stored('interview', '/api/jobs/1')).application).toMatchObject({
      status: 'interview',
      notes: 'Call on Monday',
    })
    await main.getByRole('link', { name: 'Applications' }).click()
    await page.getByRole('tab', { name: 'Answered' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Answered' })).toContainText('Example 0')
    await proof.screen('answered')
  })

  await test.step('delete: the posting is back in the list', async () => {
    await page.getByRole('tabpanel', { name: 'Answered' }).getByRole('heading').getByRole('link').click()
    await application.getByRole('button', { name: 'Delete' }).click()
    await application.getByRole('button', { name: 'Delete it' }).click()
    await expect(page.getByRole('button', { name: 'Mark as applied' })).toBeEnabled()
    await expect(posting(page, 0)).toBeVisible()
    await proof.screen('deleted')
    expect(await proof.stored('deleted', '/api/applications')).toEqual([])
  })
})
