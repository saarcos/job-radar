import { readFile } from 'node:fs/promises'

import { expect, posting, test } from '../harness.mts'

// The fake model takes 3 seconds.
const WRITTEN = { timeout: 15_000 }

test('adapt-resume', async ({ page, proof }) => {
  const headline = page.getByRole('textbox', { name: 'Headline' })

  await test.step('adapt: written from the posting', async () => {
    await page.goto('/')
    await posting(page, 0).click()
    await page.getByRole('button', { name: 'Adapt resume' }).click()
    await expect(page.getByRole('button', { name: 'Writing' })).toBeDisabled()
    await proof.screen('writing')
    await expect(page).toHaveURL(/\/resume-versions\/1$/, WRITTEN)
    await expect(page.getByRole('heading', { name: 'Resume for Example 0' })).toBeVisible()
  })

  await test.step('check: what the model made up is marked', async () => {
    const invented = page.getByRole('list', { name: 'It says what your facts do not' })
    await expect(invented.getByRole('listitem')).toHaveCount(1)
    await expect(invented).toContainText('Kubernetes')
    await proof.screen('marked')
  })

  await test.step('edit: the PDF waits for the change to be saved', async () => {
    await headline.fill('Backend Developer who tests')
    await expect(page.getByRole('link', { name: 'Download PDF' })).toBeDisabled()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
    await page.reload()
    await expect(headline).toHaveValue('Backend Developer who tests')
    await proof.screen('edited')
    const version = await proof.stored('version-1', '/api/resume-versions/1')
    expect(version.content.headline).toBe('Backend Developer who tests')
    expect(version.edited_at).not.toBeNull()
  })

  await test.step('pdf: what is downloaded is a PDF', async () => {
    // Asked for before the click: it could start before anyone waits for it.
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download PDF' }).click()
    const pdf = await readFile(await (await downloading).path())
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    await proof.file('resume.pdf', pdf)
  })

  await test.step('regenerate: another version, and the one before stays', async () => {
    await page.getByRole('textbox', { name: 'What to change' }).fill('Make the summary shorter.')
    await page.getByRole('button', { name: 'Regenerate' }).click()
    await expect(page).toHaveURL(/\/resume-versions\/2$/, WRITTEN)
    await proof.screen('regenerated')
    expect(await proof.stored('versions', '/api/resume-versions?job_posting_id=1')).toHaveLength(2)
  })

  await test.step('reopen: from the posting, at no cost', async () => {
    await page.getByRole('link', { name: 'Back to the posting' }).click()
    await page.getByRole('link', { name: 'Open resume' }).click()
    await expect(page).toHaveURL(/\/resume-versions\/2$/)
  })

  await test.step('cost: each call is in Investment', async () => {
    expect((await proof.stored('spend', '/api/spend')).calls).toBe(2)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Investment' }).click()
    await expect(page.getByRole('row', { name: /^Adapted resumes/ })).toContainText('$0.14')
    await proof.screen('investment')
  })
})
