import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const PUBLIC = new URL('../public/', import.meta.url)

// Chrome refuses to load an extension whose manifest names a file it lacks.
test('every file the manifest names is there', () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', PUBLIC), 'utf8'))
  const named: string[] = [
    ...Object.values<string>(manifest.icons),
    ...Object.values<string>(manifest.action.default_icon),
    manifest.action.default_popup,
  ]

  expect(named.filter((path) => !existsSync(new URL(path, PUBLIC)))).toEqual([])
})
