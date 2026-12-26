import { readFile } from 'node:fs/promises'

import { expect, posting, test } from '../harness.mts'

// The fake model takes 3 seconds.
const WRITTEN = { timeout: 15_000 }
const FIRST = 'You ship small changes, and that is how I like to work.'
const REASON = 'I have bought from you for years.'
const ANOTHER = 'My first job ran on software like yours.'

test('why-them', async ({ page, context, request, proof }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const sheet = page.getByRole('region', { name: 'Why them' })
  const box = sheet.getByRole('textbox', { name: 'Why them' })
  const copied = () => page.evaluate(() => navigator.clipboard.readText())
  const stored = async (name: string) =>
    (await proof.stored(name, '/api/resume-versions/1')).content

  await test.step('written with the resume, and not in its PDF', async () => {
    await page.goto('/')
    await posting(page, 0).click()
    await button('Adapt resume').click()
    await expect(page).toHaveURL(/\/resume-versions\/1$/, WRITTEN)
    await expect(box).toHaveValue(FIRST)
    await sheet.scrollIntoViewIfNeeded()
    await proof.screen('written')
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download PDF' }).click()
    await proof.file('resume.pdf', await readFile(await (await downloading).path()))
  })

  await test.step('edited: what nobody said is found, and it is saved', async () => {
    await box.fill('I led 99 people.')
    await button('Save').click()
    await expect(sheet.getByText('99 appears nowhere in your facts.')).toBeVisible()
    await sheet.scrollIntoViewIfNeeded()
    await proof.screen('found')
    expect((await stored('edited')).interest).toBe('I led 99 people.')
  })

  await test.step('only this again: from the reason, and the rest stays', async () => {
    const before = await stored('before')
    await button('Write only this again').click()
    await sheet.getByRole('textbox', { name: 'Your real reason' }).fill(REASON)
    await sheet.scrollIntoViewIfNeeded()
    await proof.screen('asked')
    await button('Write it').click()
    await expect(button('Writing')).toBeDisabled()
    await expect(button('Regenerate')).toBeDisabled()
    await proof.screen('writing')
    await expect(box).toHaveValue(REASON, WRITTEN)
    await expect(page.getByText('99 appears nowhere in your facts.')).toBeHidden()
    expect(await stored('rewritten')).toEqual({ ...before, interest: REASON })
    await button('Copy').click()
    await expect(sheet.getByText('Copied')).toBeVisible()
    expect(await copied()).toBe(REASON)
  })

  await test.step('left while it is written: it is there on coming back', async () => {
    await button('Write only this again').click()
    // The one of the last time is still there, to change it.
    const reason = sheet.getByRole('textbox', { name: 'Your real reason' })
    await expect(reason).toHaveValue(REASON)
    await reason.fill(ANOTHER)
    await button('Write it').click()
    await page.getByRole('link', { name: 'Back to the posting' }).click()
    await page.getByRole('link', { name: 'Open resume' }).click()
    await expect(button('Writing')).toBeDisabled()
    await expect(box).toHaveValue(ANOTHER, WRITTEN)
    await expect(button('Write only this again')).toBeVisible()
  })

  await test.step('copied from the posting, for the form', async () => {
    await page.getByRole('link', { name: 'Back to the posting' }).click()
    await button('Copy why them').scrollIntoViewIfNeeded()
    await proof.screen('posting')
    await button('Copy why them').click()
    await expect(button('Copied')).toBeVisible()
    expect(await copied()).toBe(ANOTHER)
  })

  await test.step('its cost is a line of its own', async () => {
    await page.goto('/investment')
    await expect(page.getByText('Reasons to apply')).toBeVisible()
    await proof.screen('investment')
  })

  await test.step('sent: only read and copied', async () => {
    const data = { status: 'applied', resume_version_id: 1, notes: null }
    expect((await request.post('/api/jobs/1/application', { data })).ok()).toBe(true)
    await page.goto('/resume-versions/1')
    await expect(box).toBeDisabled()
    await expect(button('Copy')).toBeVisible()
    await expect(button('Write only this again')).toHaveCount(0)
    await sheet.scrollIntoViewIfNeeded()
    await proof.screen('sent')
    const refused = await request.post('/api/resume-versions/1/interest', { data: {} })
    expect(refused.status()).toBe(409)
  })
})
