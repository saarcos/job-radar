#!/usr/bin/env node
/**
 * Runs and drives a throwaway Job Radar. SKILL.md says when to use each command.
 *
 *   node .claude/skills/verify-jobradar/scripts/verify.mjs <command> [--port 8200]
 *
 *   up                      build this checkout, start it empty and seed it
 *   doctor                  is this instance worth driving? Changes nothing
 *   drive <journey> [...]   run journeys/<journey>.spec.mts and keep the evidence
 *   sql "<query>"           read its database; writing is refused
 *   logs                    the log of its API
 *   down                    remove what `up` made; the evidence stays
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = join(SKILL, '..', '..', '..')
const E2E = join(REPO, 'e2e')
const PLAYWRIGHT = join(E2E, 'node_modules', '@playwright', 'test', 'cli.js')

// All that ends up in the running app: what the Dockerfile copies, and what the
// testbed mounts. Changing any of it makes the instance old.
const BUILT_FROM = [
  'Dockerfile', '.dockerignore', 'entrypoint.sh', 'alembic.ini', 'pyproject.toml', 'uv.lock',
  'README.md', 'src', 'migrations', 'web', 'testbed', 'tests/fakes.py',
]

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string', default: '8200' } },
})
const [command, ...rest] = positionals
const port = Number(values.port)
if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`not a port: ${values.port}`)
// 8000 is the user's own Job Radar, and 8100 the testbed of e2e/ and perf/.
if (port === 8000 || port === 8100) fail(`${port} belongs to another Job Radar: use another port`)

const project = `jobradar-verify-${port}`
const url = `http://127.0.0.1:${port}`
const stateDir = join(SKILL, '.state')
const stateFile = join(stateDir, `${port}.json`)
const portFile = join(stateDir, `${port}.compose.yml`)

const commands = { up, doctor, drive, sql, logs, down }
if (!Object.hasOwn(commands, command ?? '')) fail(`commands: ${Object.keys(commands).join(', ')}`)
await commands[command]()

async function up() {
  const running = containerOf('api') !== ''
  // Its project has the same name in every checkout: this would replace theirs.
  if (running && !existsSync(portFile)) fail(`another checkout runs ${project}: pass --port`)
  if (!running && (await answers('/'))) fail(`something else is on port ${port}: pass --port`)

  mkdirSync(stateDir, { recursive: true })
  // If this fails halfway, doctor must not take what was there before for new.
  rmSync(stateFile, { force: true })
  // !override: without it, compose would add this port to the testbed's own.
  writeFileSync(
    portFile,
    `services:\n  api:\n    ports: !override\n      - "127.0.0.1:${port}:8000"\n`,
  )
  // Before the build: a file changed during it makes the instance old, not new.
  const state = { url, project, head: git('rev-parse', 'HEAD').trim(), fingerprint: fingerprint() }
  // --force-recreate: testbed/ is mounted, so changing it alone would restart
  // nothing. It also empties the database, which lives in memory.
  must('docker', compose('up', '-d', '--build', '--force-recreate', '--wait', 'db', 'api'))
  writeFileSync(stateFile, JSON.stringify(state, null, 2))

  // Not `npm` alone: on Windows it is a .cmd, which only a shell runs.
  if (!existsSync(PLAYWRIGHT)) must('npm ci', [], { cwd: E2E, shell: true })
  must(process.execPath, [PLAYWRIGHT, 'install', 'chromium'], { cwd: E2E })
  await doctor()
}

async function doctor() {
  const checks = []
  const check = (ok, what, fix) => checks.push({ ok: Boolean(ok), what, fix })

  for (const service of ['db', 'api']) {
    const id = containerOf(service)
    const health = id && run('docker', ['inspect', '-f', '{{.State.Health.Status}}', id]).trim()
    check(health === 'healthy', `${service} is healthy (${health || 'not running'})`, 'run up')
  }
  const published = containerOf('api') && run('docker', compose('port', 'api', '8000')).trim()
  check(published === `127.0.0.1:${port}`, `port ${port} is this instance's`, 'run up')
  check((await answers('/api/health')) === 200, `${url}/api/health answers 200`, 'see logs')
  const models = Object.values((await json('/api/model')) ?? {})
  check(
    models.length > 0 && models.every(({ name }) => name === 'testbed'),
    'its model is the fake one, so nothing is paid for',
    'do not drive it: it may be a real Job Radar',
  )
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null
  check(
    state?.fingerprint === fingerprint(),
    `it was built from the code as it is now (${git('rev-parse', '--short', 'HEAD').trim()}${dirty() ? ' + uncommitted changes' : ''})`,
    'run up: the code changed since',
  )
  check(existsSync(PLAYWRIGHT), 'Playwright is installed in e2e/', 'run up')

  for (const { ok, what, fix } of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` -> ${fix}`}`)
  if (checks.some(({ ok }) => !ok)) fail('not worth driving')
  console.log(`Ready: ${url}`)
}

async function drive() {
  const known = readdirSync(join(SKILL, 'journeys'))
    .filter((file) => file.endsWith('.spec.mts'))
    .map((file) => file.replace('.spec.mts', ''))
  const unknown = rest.filter((name) => !known.includes(name))
  if (rest.length === 0 || unknown.length > 0) fail(`journeys: ${known.join(', ')}`)
  await doctor()

  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-')
  const evidence = join(SKILL, 'evidence', `${stamp}_${port}_${rest.length === 1 ? rest[0] : `${rest.length}-journeys`}`)
  mkdirSync(evidence, { recursive: true })
  const { status } = spawnSync(
    process.execPath,
    // Anchored: 'sync' would also run 'scratch-sync'.
    [PLAYWRIGHT, 'test', '-c', join(SKILL, 'playwright.config.mts'), ...rest.map((name) => `[\\\\/]${name}\\.spec\\.mts$`)],
    { cwd: E2E, stdio: 'inherit', env: { ...process.env, VERIFY_URL: url, VERIFY_EVIDENCE: evidence, VERIFY_DB: containerOf('db') } },
  )
  writeFileSync(join(evidence, 'api.log'), run('docker', compose('logs', '--no-color', 'api')))
  writeFileSync(
    join(evidence, 'run.json'),
    JSON.stringify({ ...JSON.parse(readFileSync(stateFile, 'utf8')), uncommitted: dirty(), journeys: rest, passed: status === 0 }, null, 2),
  )
  console.log(`Evidence: ${relative(REPO, evidence).replaceAll('\\', '/')}`)
  process.exitCode = status ?? 1
}

function sql() {
  if (rest.length !== 1) fail('sql takes one query, in quotes')
  must('docker', compose(
    'exec', '-T', '-e', 'PGOPTIONS=-c default_transaction_read_only=on',
    'db', 'psql', '-U', 'jobradar', '-d', 'jobradar_testbed_test', '-c', rest[0],
  ))
}

function logs() {
  must('docker', compose('logs', '--no-color', 'api'))
}

function down() {
  if (!existsSync(portFile)) return console.log(`Nothing to remove: up did not run on ${port} from this checkout`)
  // By the name of the project: only what up made. --rmi local: its image too.
  must('docker', compose('down', '--volumes', '--rmi', 'local'))
  rmSync(stateFile, { force: true })
  rmSync(portFile)
  console.log(`Removed ${project}. The evidence stays in .claude/skills/verify-jobradar/evidence/`)
}

function compose(...args) {
  return ['compose', '-p', project, '-f', join(REPO, 'testbed', 'compose.yml'), '-f', portFile, ...args]
}

/** The id of its container, or '' if it is not running. */
function containerOf(service) {
  return run('docker', [
    'ps', '-q',
    '--filter', `label=com.docker.compose.project=${project}`,
    '--filter', `label=com.docker.compose.service=${service}`,
  ]).trim()
}

/** The status that an address answers with; null if nothing answers. */
async function answers(path) {
  try {
    return (await fetch(url + path, { signal: AbortSignal.timeout(5000) })).status
  } catch {
    return null
  }
}

async function json(path) {
  try {
    return await (await fetch(url + path, { signal: AbortSignal.timeout(5000) })).json()
  } catch {
    return null
  }
}

/** Of the code as it is on disk, committed or not. */
function fingerprint() {
  const files = git('ls-files', '-co', '--exclude-standard', '-z', '--', ...BUILT_FROM)
  const hash = createHash('sha256')
  for (const file of [...new Set(files.split('\0'))].filter(Boolean).sort()) {
    const path = join(REPO, file)
    // One that was deleted and not committed is still listed.
    if (existsSync(path)) hash.update(file).update('\0').update(readFileSync(path))
  }
  return hash.digest('hex')
}

function dirty() {
  return git('status', '--porcelain', '--', ...BUILT_FROM).trim() !== ''
}

function git(...args) {
  return run('git', ['-C', REPO, ...args])
}

function run(program, args) {
  const { status, stdout, stderr, error } = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 2 ** 28 })
  if (error || status !== 0) fail(`${program} ${args.join(' ')}\n${error?.message ?? stderr}`)
  return stdout
}

function must(program, args, options = {}) {
  const { status } = spawnSync(program, args, { stdio: 'inherit', ...options })
  if (status !== 0) fail(`failed: ${program} ${args.join(' ')}`)
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
