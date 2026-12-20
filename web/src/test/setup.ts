import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Testing Library does this by itself only when the test functions are global.
afterEach(cleanup)

// jsdom draws nothing, so it has nothing to scroll to.
Element.prototype.scrollIntoView = () => {}
