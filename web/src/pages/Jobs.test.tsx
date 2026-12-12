import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, test } from 'vitest'

import { routes } from '../routes'

test('the screen opens at the root address', async () => {
  render(<RouterProvider router={createMemoryRouter(routes)} />)

  expect(await screen.findByRole('heading', { name: 'Job Radar' })).toBeDefined()
})
