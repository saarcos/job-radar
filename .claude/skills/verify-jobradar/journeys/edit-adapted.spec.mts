import { readFile } from 'node:fs/promises'

import { expect, posting, test } from '../harness.mts'

// The fake model takes 3 seconds.
const WRITTEN = { timeout: 15_000 }
const ADDED = 'Trained 4 developers to write their own tests.'

test('edit-adapted', async ({ page, request, proof }) => {
  const entries = (part: string) =>
    page.getByRole('region', { name: part, exact: true }).getByRole('heading', { level: 4 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const qa = page.getByRole('region', { name: 'Globex QA Analyst' })
  const save = async () => {
    await button('Save').click()
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  }
  const pdf = async (name: string) => {
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download PDF' }).click()
    await proof.file(name, await readFile(await (await downloading).path()))
  }

  // The resume of the seed has no projects. The model leaves this one out.
  const project = { name: 'Price Tracker', kind: null, repo_url: null, live_url: null, stack: [] }
  const bullets = ['Reads the prices of 12 shops.', 'Warns by email.']
  expect((await request.post('/api/projects', { data: { ...project, bullets } })).ok()).toBe(true)

  await test.step('what the model chose: every job, and no project', async () => {
    await page.goto('/')
    await posting(page, 0).click()
    await button('Adapt resume').click()
    await expect(page).toHaveURL(/\/resume-versions\/1$/, WRITTEN)
    await expect(entries('Experience')).toHaveText(['Acme', 'Globex'])
    await expect(page.getByRole('list', { name: 'Projects left out' })).toContainText('Price Tracker')
    await pdf('before.pdf')
  })

  await test.step('order: the QA job goes first', async () => {
    await button('Move Globex, QA Analyst up').click()
    await expect(entries('Experience')).toHaveText(['Globex', 'Acme'])
  })

  await test.step('add: a bullet, and the project', async () => {
    await qa.getByRole('button', { name: 'Add a bullet' }).click()
    await page.keyboard.type(ADDED)
    await expect(qa.getByRole('textbox', { name: 'Bullet 2' })).toHaveValue(ADDED)
    await qa.scrollIntoViewIfNeeded()
    await proof.screen('jobs')
    await button('Add: Price Tracker').click()
    await expect(entries('Projects')).toHaveText(['Price Tracker'])
    await save()
    await page.reload()
    await expect(entries('Experience')).toHaveText(['Globex', 'Acme'])
    await expect(entries('Projects')).toHaveText(['Price Tracker'])
    await expect(qa.getByRole('textbox', { name: 'Bullet 2' })).toHaveValue(ADDED)
    await page.getByRole('heading', { name: 'Projects' }).scrollIntoViewIfNeeded()
    await proof.screen('projects')
    const { content, validation } = await proof.stored('ordered', '/api/resume-versions/1')
    expect(content.experiences.map(({ id }: { id: number }) => id)).toEqual([2, 1])
    expect(content.projects[0].bullets).toHaveLength(2)
    expect(JSON.stringify(validation)).not.toContain('developers')
    await pdf('ordered.pdf')
    expect(JSON.stringify(await proof.stored('facts', '/api/facts'))).not.toContain(ADDED)
  })

  await test.step('leave out: a job goes, and what was found in it goes too', async () => {
    await expect(page.getByRole('link', { name: 'Bullet 1, Acme' })).toBeVisible()
    await button('Leave out Acme, Backend Developer').click()
    await expect(page.getByRole('link', { name: /Acme/ })).toBeHidden()
    await save()
    await expect(page.getByText('Kubernetes')).toBeHidden()
    await page.getByRole('list', { name: 'Jobs left out' }).scrollIntoViewIfNeeded()
    await proof.screen('left-out')
    await pdf('left-out.pdf')
  })

  await test.step('regenerate with a note: the jobs stay as they were left', async () => {
    await page.getByRole('textbox', { name: 'What to change' }).fill('Make the summary shorter.')
    await button('Regenerate').click()
    await expect(page).toHaveURL(/\/resume-versions\/2$/, WRITTEN)
    await expect(entries('Experience')).toHaveText(['Globex'])
    await expect(qa.getByRole('textbox', { name: 'Bullet 2' })).toHaveValue(ADDED)
    await expect(page.getByText(/^Compared with the version of/)).toBeVisible()
    await proof.screen('regenerated')
  })

  await test.step('put back: a job left out before', async () => {
    await button('Add: Acme, Backend Developer').click()
    await save()
    await expect(entries('Experience')).toHaveText(['Globex', 'Acme'])
  })

  await test.step('refused: one that was sent cannot be changed', async () => {
    const data = { status: 'applied', resume_version_id: 2, notes: null }
    expect((await request.post('/api/jobs/1/application', { data })).ok()).toBe(true)
    await page.reload()
    await expect(page.getByText('You sent this resume, so it stays as it is.')).toBeVisible()
    for (const name of [/^Move/, /^Leave out/, /^Add/, 'Save']) {
      await expect(page.getByRole('button', { name })).toHaveCount(0)
    }
    await page.getByRole('heading', { name: 'Experience' }).scrollIntoViewIfNeeded()
    await proof.screen('sent')
    const sent = await proof.stored('sent', '/api/resume-versions/2')
    const refused = await request.put('/api/resume-versions/2', { data: sent.content })
    expect(refused.status()).toBe(409)
    await pdf('sent.pdf')
  })
})
