import { test as base, expect, type Page } from '@playwright/test'

export { expect }

/** As Playwright's, but each test starts with the same 20 postings and a resume. */
export const test = base.extend<{ reset: void }>({
  reset: [
    async ({ request }, use) => {
      const response = await request.post('/testbed/reset?postings=20')
      expect(response.ok(), 'the testbed is reset').toBe(true)
      await use()
    },
    // Even if the test does not ask for it: forgetting it would tie one to another.
    { auto: true },
  ],
})

/** A posting in the list, by its number. Their companies are 'Example 0' to 'Example 19'. */
export const posting = (page: Page, number: number) =>
  page
    .getByRole('list', { name: 'Postings' })
    // The whole number: 'Example 1' is also the start of 'Example 10'.
    .getByRole('link', { name: new RegExp(`Example ${number}\\b`) })

/** Go to one of the lists, and wait for it: All, New, Seen or Dismissed. */
export async function openTab(page: Page, name: string) {
  const tab = page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name })
  await tab.click()
  // Or what comes next could be looked for, and found, in the list before.
  await expect(tab).toHaveAttribute('aria-current', 'page')
}
