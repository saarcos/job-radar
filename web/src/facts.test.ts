import { describe, expect, test } from 'vitest'

import { bulletsFrom, splitList } from './facts'

describe('splitting a list by commas', () => {
  test.each([
    ['Python, FastAPI,Docker', ['Python', 'FastAPI', 'Docker']],
    ['Python', ['Python']],
    ['', []],
    [' , Python, ,', ['Python']],
    ['English (professional, daily), Spanish', ['English (professional, daily)', 'Spanish']],
    ['Go (a, b, c), SQL (d, e), CSS', ['Go (a, b, c)', 'SQL (d, e)', 'CSS']],
    ['Go, SQL (basic)', ['Go', 'SQL (basic)']],
  ])('%j', (text, list) => {
    expect(splitList(text)).toEqual(list)
  })
})

describe('the bullets in a pasted text', () => {
  test.each([
    ['one per line', 'Built APIs\r\nCut costs\n', ['Built APIs', 'Cut costs']],
    ['without their markers', '• Built APIs\n\n  - Cut costs\n* Led', ['Built APIs', 'Cut costs', 'Led']],
    [
      'joining a long one cut in lines, as a PDF does',
      '• Built APIs that\nserve 3 clients\n• Cut costs',
      ['Built APIs that serve 3 clients', 'Cut costs'],
    ],
    ['leaving a minus that belongs to a number', '-30% costs\nBuilt APIs', ['-30% costs', 'Built APIs']],
    ['none', ' \n', []],
  ])('%s', (_, text, bullets) => {
    expect(bulletsFrom(text)).toEqual(bullets)
  })
})
