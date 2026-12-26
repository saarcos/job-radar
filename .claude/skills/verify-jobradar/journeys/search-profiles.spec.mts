import { expect, hiresIn, posting, test } from '../harness.mts'

const USA = '**Headquarters:** Remote - USA'

test('search-profiles', async ({ page, proof }) => {
  hiresIn(10, 'worldwide', '**Headquarters:** Remote - Americas')
  hiresIn(1, 'worldwide', '**Headquarters:** United States | Remote')
  hiresIn(2, 'worldwide', `${USA}\n\nYou must be based in the United States.`)
  hiresIn(3, ['US'])
  hiresIn(4, 'worldwide', USA)

  const profile = page.getByRole('combobox', { name: 'Profile' })
  const rows = page.getByRole('list', { name: 'Postings' }).getByRole('listitem')
  const save = page.getByRole('button', { name: 'Save', exact: true })

  await test.step('add: it says how many it would show, before it is saved', async () => {
    await page.goto('/')
    await expect(rows).toHaveCount(20)
    await profile.selectOption({ label: '+ Add a profile' })
    await expect(page.getByRole('heading', { name: 'New search profile' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Name' }).fill('From Ecuador')
    await page.getByRole('textbox', { name: 'Any other word' }).fill('engineer')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    // It counts a moment after the last change: until then, it says all 20.
    const count = page.getByTestId('count')
    await expect(count).toHaveText(/^1?\d of 20 postings match$/)
    const promised = Number.parseInt(await count.innerText())
    await proof.screen('new')
    await save.click()
    await expect(page).toHaveURL(/\/searches\/3\?profile=3$/)
    await expect(profile.locator('option:checked')).toHaveText('From Ecuador')
    const { total } = await proof.stored('engineers', '/api/jobs?profile_id=3')
    expect(total).toBeGreaterThan(0)
    expect(total, 'as many as it said before saving').toBe(promised)
    await expect(rows).toHaveCount(total)
  })

  await test.step('leave: what is not saved is asked about', async () => {
    await page.getByRole('button', { name: 'Remove engineer' }).click()
    await profile.selectOption({ label: 'All postings' })
    const question = page.getByRole('alertdialog', { name: 'Your changes are not saved' })
    await expect(question).toBeVisible()
    await proof.screen('leaving')
    await question.getByRole('button', { name: 'Keep editing' }).click()
  })

  await test.step('place: who hires only elsewhere is left out, or marked', async () => {
    await page.getByRole('combobox', { name: 'Country you live in' }).selectOption('EC')
    for (const region of ['Americas', 'Latin America', 'South America']) {
      await page.getByRole('checkbox', { name: region, exact: true }).check()
    }
    await save.click()
    await expect(rows).toHaveCount(19)
    await expect(posting(page, 3)).toBeHidden()
    await expect(posting(page, 10)).toContainText('Open to you')
    await expect(posting(page, 1)).toContainText('Maybe only: United States')
    await expect(posting(page, 2)).toContainText('Says no: United States')
    await expect(posting(page, 4)).toContainText('Says no: United States')
    // The likeliest to take the user first.
    await expect(rows.first()).toContainText('Example 10')
    await expect(rows.nth(16)).toContainText('Example 1')
    await expect(rows.nth(17)).toContainText('Example 2')
    await expect(rows.last()).toContainText('Example 4')
    await proof.screen('marks')
    await proof.stored('marks', '/api/jobs?profile_id=3')
  })

  await test.step('sentence: the one that says no is highlighted in the posting', async () => {
    await posting(page, 2).click()
    const sentence = page.getByRole('article').locator('mark')
    await expect(sentence).toHaveText('You must be based in the United States.')
    // To the middle: at the foot, the buttons of the posting would cover it.
    await sentence.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await proof.screen('sentence')
  })

  await test.step('line: with no such sentence, the location is highlighted', async () => {
    await posting(page, 4).click()
    const line = page.getByRole('article').locator('mark')
    await expect(line).toHaveText('Remote - USA')
    await line.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await proof.screen('line')
  })

  await test.step('hide: those that say no', async () => {
    // Not check(): the box is the address, and changes a moment after the click.
    const hide = page.getByRole('checkbox', { name: 'Hide “Says no”' })
    await hide.click()
    await expect(hide).toBeChecked()
    await expect(rows).toHaveCount(17)
    await expect(posting(page, 2)).toBeHidden()
    await expect(posting(page, 4)).toBeHidden()
    await expect(posting(page, 1)).toBeVisible()
    await proof.screen('hidden')
    await hide.click()
    await expect(hide).not.toBeChecked()
    await expect(rows).toHaveCount(19)
  })

  await test.step('leave out: titles that mention a word', async () => {
    await page.getByRole('link', { name: 'Edit profile' }).click()
    await page.getByRole('textbox', { name: 'Other words' }).fill('sales')
    await save.click()
    await expect(rows.filter({ hasText: 'Sales Manager' })).toHaveCount(0)
    const { items } = await proof.stored('no-sales', '/api/jobs?profile_id=3')
    expect(items.some((job: any) => /sales/i.test(job.title))).toBe(false)
    await expect(rows).toHaveCount(items.length)
  })

  await test.step('default: Job Radar opens with it, and it cannot be deleted', async () => {
    await page.getByRole('checkbox', { name: 'Open Job Radar with this profile' }).check()
    await save.click()
    await expect(page.getByText('Job Radar opens with this profile.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete' })).toBeHidden()
    await page.goto('/')
    await expect(profile.locator('option:checked')).toHaveText('From Ecuador')
    await proof.screen('default')
  })

  await test.step('delete: it asks first, and goes to the default one', async () => {
    await profile.selectOption({ label: 'Ten words' })
    await page.getByRole('link', { name: 'Edit profile' }).click()
    await page.getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('Delete this search profile?')
    await page.getByRole('button', { name: 'Delete it' }).click()
    await expect(profile.locator('option:checked')).toHaveText('From Ecuador')
    await expect(profile.locator('option', { hasText: 'Ten words' })).toHaveCount(0)
    await proof.screen('deleted')
    const profiles = await proof.stored('profiles', '/api/search-profiles')
    expect(profiles.map(({ name, is_default }: any) => [name, is_default])).toEqual(
      expect.arrayContaining([['All postings', false], ['From Ecuador', true]]),
    )
    expect(profiles).toHaveLength(2)
  })
})
