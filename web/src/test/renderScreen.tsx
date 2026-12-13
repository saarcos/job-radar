import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { createQueryClient } from '../api/queries'
import { routes } from '../routes'

/** Open the screen at an address, as main.tsx does. */
export function renderScreen(address = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [address] })
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const currentAddress = () => router.state.location.pathname + router.state.location.search
  return { user: userEvent.setup(), currentAddress }
}
