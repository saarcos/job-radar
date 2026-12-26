import base from '../../../e2e/playwright.config.ts'

// Run it with scripts/verify.mjs drive, which checks the instance first. The
// config of e2e/, against this instance and keeping the proof of what passes too.
const evidence = process.env.VERIFY_EVIDENCE
const url = process.env.VERIFY_URL
if (!evidence || !url) throw new Error('run it with scripts/verify.mjs drive')

export default {
  ...base,
  testDir: 'journeys',
  testMatch: '*.spec.mts',
  outputDir: `${evidence}/traces`,
  // Longer than a test of e2e/: a journey goes through a whole feature.
  timeout: 90_000,
  reporter: [['list'], ['json', { outputFile: `${evidence}/results.json` }]],
  use: { ...base.use, baseURL: url, trace: 'on' },
}
