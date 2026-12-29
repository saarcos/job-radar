import { expect, test } from '../harness.mts'

test('first-resume', async ({ page, request, proof }) => {
  const reset = await request.post('/testbed/reset?postings=20&facts=false')
  expect(reset.ok(), 'the testbed is reset with no resume').toBe(true)
  // The search is only asked for while no profile filters anything, as in a new
  // Job Radar, and the testbed brings one that does.
  expect((await request.delete('/api/search-profiles/2')).ok()).toBe(true)
  const next = page.getByRole('button', { name: 'Next' })
  const step = (name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible()

  await test.step('entrance: with no resume, it starts at the welcome', async () => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/welcome$/)
    await step('Start with your resume')
    await proof.screen('welcome')
  })

  await test.step('by hand: six steps', async () => {
    await page.getByRole('button', { name: 'Fill it in by hand' }).click()
    await step('Profile')
    await page.getByRole('textbox', { name: 'Full name' }).fill('Grace Example')
    await page.getByRole('textbox', { name: 'Headline' }).fill('QA Engineer')
    await page.getByRole('textbox', { name: 'Location' }).fill('Quito, Ecuador')
    await page.getByRole('textbox', { name: 'Email' }).fill('grace@example.com')
    await page.getByRole('combobox', { name: 'Language you write it in' }).selectOption('en')
    await next.click()

    await step('Experience')
    await page.getByRole('button', { name: 'Add a job' }).click()
    const job = page.getByRole('group', { name: 'Job 1' })
    await job.getByRole('textbox', { name: 'Role' }).fill('QA Engineer')
    await job.getByRole('textbox', { name: 'Company' }).fill('Initech')
    await job.getByLabel('Start').fill('2022-05')
    await job.getByRole('checkbox', { name: 'I work here now' }).check()
    await job.getByRole('textbox', { name: 'Technologies' }).fill('Playwright, Python')
    await job.getByRole('button', { name: 'Add a bullet' }).click()
    await job.getByRole('textbox', { name: 'Bullet 1' }).fill('Wrote 40 end-to-end tests.')
    await proof.screen('job')
    await next.click()

    for (const optional of ['Projects', 'Education', 'Skills']) {
      await step(optional)
      await next.click()
    }
    await step('Certifications')
    await page.getByRole('button', { name: 'Save my resume' }).click()
  })

  await test.step('stored: all of it, at once', async () => {
    await step('What are you looking for?')
    const facts = await proof.stored('facts', '/api/facts')
    expect(facts.profile).toMatchObject({ full_name: 'Grace Example', facts_language: 'en' })
    expect(facts.experiences).toHaveLength(1)
    expect(facts.experiences[0]).toMatchObject({ company: 'Initech', start_date: '2022-05', end_date: null })
    await proof.screen('search')
  })

  await test.step('search: the app opens with it', async () => {
    await page.getByRole('textbox', { name: /^Titles in fields/ }).fill('data engineer')
    await page.getByRole('spinbutton', { name: /^Technologies in your resume/ }).fill('40')
    await proof.screen('apart')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await step('Your search is saved')
    const profiles = await proof.stored('profiles', '/api/search-profiles')
    expect(profiles.find((profile: any) => profile.is_default)).toMatchObject({
      name: 'My search',
      beginner_keywords: ['data engineer'],
      min_tech_match: 40,
    })
    await page.getByRole('link', { name: 'Open it now' }).click()
    await expect(page.getByRole('combobox', { name: 'Profile' }).locator('option:checked')).toHaveText('My search')
    await proof.screen('postings')
  })
})
