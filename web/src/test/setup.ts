import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Testing Library does this by itself only when the test functions are global.
afterEach(cleanup)
