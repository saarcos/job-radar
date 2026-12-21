// Starts dist/ afresh, with what does not need compiling. tsc adds the rest.
import { cpSync, rmSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
cpSync('public', 'dist', { recursive: true })
