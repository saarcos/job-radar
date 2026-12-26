import { readFile } from 'node:fs/promises'

import { expect, test } from '../harness.mts'

test('edit-resume', async ({ page, proof }) => {
  const parts = page.getByRole('navigation', { name: 'Parts of your resume' })
  const form = (name: string) => page.getByRole('form', { name, exact: true })
  const saved = (name: string) => expect(form(name).getByRole('status')).toHaveText('Saved')
  const save = (name: string) => form(name).getByRole('button', { name: 'Save' }).click()

  await test.step('index: what the resume has', async () => {
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Resume' }).click()
    await expect(parts.getByRole('link', { name: 'Acme' })).toBeVisible()
    await expect(parts.getByRole('link', { name: 'Globex' })).toBeVisible()
    await proof.screen('index')
  })

  await test.step('leave: what is not saved is asked about', async () => {
    await parts.getByRole('link', { name: 'Profile' }).click()
    await form('Profile').getByRole('textbox', { name: 'Headline' }).fill('Backend Engineer')
    await parts.getByRole('link', { name: 'Skills' }).click()
    const question = page.getByRole('alertdialog', { name: 'Your changes are not saved' })
    await expect(question).toBeVisible()
    await proof.screen('leaving')
    await question.getByRole('button', { name: 'Keep editing' }).click()
    await expect(form('Profile').getByRole('textbox', { name: 'Headline' })).toHaveValue('Backend Engineer')
  })

  await test.step('profile: what is saved is there after a reload', async () => {
    await save('Profile')
    await saved('Profile')
    await page.reload()
    await expect(form('Profile').getByRole('textbox', { name: 'Headline' })).toHaveValue('Backend Engineer')
    expect((await proof.stored('profile', '/api/facts')).profile.headline).toBe('Backend Engineer')
  })

  await test.step('add: a job, with its bullets', async () => {
    await parts.getByRole('link', { name: 'Add a job' }).click()
    const job = form('New job')
    await job.getByRole('textbox', { name: 'Role' }).fill('Support Engineer')
    await job.getByRole('textbox', { name: 'Company' }).fill('Initech')
    await job.getByLabel('Start').fill('2019-02')
    await job.getByLabel('End').fill('2021-01')
    await job.getByRole('button', { name: 'Add a bullet' }).click()
    await job.getByRole('textbox', { name: 'Bullet 1' }).fill('Answered 30 tickets a day.')
    // Enter goes on to the next one.
    await page.keyboard.press('Enter')
    await job.getByRole('textbox', { name: 'Bullet 2' }).fill('Wrote the internal manual.')
    await save('New job')
    await expect(page).toHaveURL(/\/resume\/experiences\/3$/)
    await saved('Edit job')
    await expect(parts.getByRole('link', { name: 'Initech' })).toBeVisible()
    await proof.screen('job')
  })

  await test.step('order: the arrows change it, and store it at once', async () => {
    const companies = async (name: string) =>
      (await proof.stored(name, '/api/facts')).experiences.map((job: any) => job.company)
    expect(await companies('order-before')).toEqual(['Acme', 'Globex', 'Initech'])
    await parts.getByRole('button', { name: 'Move Initech up' }).click()
    await expect(parts.getByRole('button', { name: /^Move \w+ up$/ }).nth(1)).toHaveAccessibleName('Move Initech up')
    expect(await companies('order-after')).toEqual(['Acme', 'Initech', 'Globex'])
  })

  await test.step('skills: a group is a line of the resume', async () => {
    await parts.getByRole('link', { name: 'Skills' }).click()
    await form('Skills').getByRole('button', { name: 'Add a group' }).click()
    await form('Skills').getByRole('textbox', { name: 'Title of group 3' }).fill('Tools')
    await form('Skills').getByRole('textbox', { name: 'Skills of group 3' }).fill('Docker, Git')
    await save('Skills')
    await saved('Skills')
    const { skills } = await proof.stored('skills', '/api/facts')
    expect(skills.filter((skill: any) => skill.category === 'Tools').map((skill: any) => skill.name)).toEqual(['Docker', 'Git'])
    await proof.screen('skills')
  })

  await test.step('pdf: it prints what is saved', async () => {
    const downloading = page.waitForEvent('download')
    await parts.getByRole('link', { name: 'Download PDF' }).click()
    const pdf = await readFile(await (await downloading).path())
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    await proof.file('resume.pdf', pdf)
  })

  await test.step('delete: it asks first, and says what is lost', async () => {
    await parts.getByRole('link', { name: 'Initech' }).click()
    await form('Edit job').getByRole('button', { name: 'Delete' }).click()
    const question = page.getByRole('alertdialog')
    await expect(question).toContainText('Delete this job and its 2 bullets?')
    await proof.screen('deleting')
    await question.getByRole('button', { name: 'Delete it' }).click()
    await expect(page).toHaveURL(/\/resume$/)
    await expect(parts.getByRole('link', { name: 'Initech' })).toBeHidden()
    expect((await proof.stored('deleted', '/api/facts')).experiences).toHaveLength(2)
    await proof.screen('deleted')
  })
})
