import { QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, type RouteObject, RouterProvider } from 'react-router'

import { createQueryClient } from '../api/queries'
import { routes } from '../routes'

/**
 * Open the screen at an address, as main.tsx does.
 *
 * @param more - Routes of the test's own, for a part that needs something given.
 */
export function renderScreen(address = '/', more: RouteObject[] = []) {
  const router = createMemoryRouter([...more, ...routes], { initialEntries: [address] })
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const currentAddress = () => router.state.location.pathname + router.state.location.search
  /** The Back button of the browser. */
  const goBack = () => act(() => router.navigate(-1))
  return { user: userEvent.setup(), currentAddress, goBack }
}
