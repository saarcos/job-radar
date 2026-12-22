import { expect, posting, test } from '../fixtures.ts'

test('applying takes the posting to Applications, and closes the resume that was sent', async ({
  page,
  request,
}) => {
  // Through the API: how a resume is written has its own test.
  const written = await request.post('/api/jobs/1/resume', { data: { regenerate: false } })
  const { id } = await written.json()

  await page.goto('/')
  await posting(page, 0).click()
  await page.getByRole('combobox', { name: 'Resume sent' }).selectOption(String(id))
  await page.getByRole('button', { name: 'Mark as applied' }).click()
  await expect(page.getByRole('button', { name: 'Marked as applied' })).toBeDisabled()
  await expect(posting(page, 1)).toBeVisible()
  await expect(posting(page, 0)).toBeHidden()

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Applications' }).click()
  const waiting = page.getByRole('tabpanel', { name: 'Waiting' }).getByRole('listitem')
  await expect(waiting).toHaveCount(1)
  await expect(waiting).toContainText('Example 0')

  await waiting.getByRole('link', { name: `Version ${id}` }).click()
  await expect(page.getByText('You sent this resume, so it stays as it is.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Headline' })).toBeDisabled()
})
