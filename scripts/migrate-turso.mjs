import fs from 'node:fs'
import path from 'node:path'

const rawUrl = process.env.TURSO_DATABASE_URL
const authToken = process.env.TURSO_AUTH_TOKEN

if (!rawUrl) {
  console.error('Set TURSO_DATABASE_URL before running migrations.')
  process.exit(1)
}

const normalized = rawUrl
  .trim()
  .replace(/^(libsql|turso):\/\//i, 'https://')
  .replace(/\/+$/, '')

let parsed
try {
  parsed = new URL(normalized)
} catch {
  console.error('Invalid TURSO_DATABASE_URL.')
  process.exit(1)
}

if (!['https:', 'http:'].includes(parsed.protocol)) {
  console.error('TURSO_DATABASE_URL must use libsql://, turso://, https://, or http://.')
  process.exit(1)
}

if (parsed.protocol === 'https:' && !authToken) {
  console.error('Set TURSO_AUTH_TOKEN for remote Turso databases.')
  process.exit(1)
}

const endpoint = normalized + '/v2/pipeline'
const headers = { 'Content-Type': 'application/json' }
if (authToken) headers.Authorization = `Bearer ${authToken}`

async function pipeline(requests) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`Turso HTTP ${res.status}`)
  const data = await res.json()
  if (!Array.isArray(data?.results)) throw new Error('Invalid Turso response.')
  return data.results
}

async function execBatch(statements) {
  if (!statements.length) return []
  const n = statements.length
  const commitStep = n + 1
  const steps = [
    { stmt: { sql: 'BEGIN IMMEDIATE', args: [] } },
    ...statements.map((stmt, i) => ({
      stmt,
      condition: { type: 'ok', step: i },
    })),
    {
      stmt: { sql: 'COMMIT', args: [] },
      condition: { type: 'ok', step: n },
    },
    {
      stmt: { sql: 'ROLLBACK', args: [] },
      condition: {
        type: 'and',
        conds: [
          { type: 'ok', step: 0 },
          { type: 'not', cond: { type: 'ok', step: commitStep } },
        ],
      },
    },
  ]
  const [res] = await pipeline([
    { type: 'batch', batch: { steps } },
    { type: 'close' },
  ])
  if (res?.type === 'error') throw new Error(res.error?.message || 'Batch error.')
  const errors = res?.response?.result?.step_errors || []
  for (let i = 0; i <= commitStep; i++) {
    if (errors[i]) throw new Error(errors[i].message || 'Migration failed.')
  }
  return res?.response?.result?.step_results || []
}

async function query(sql, args = []) {
  const [res] = await pipeline([
    { type: 'execute', stmt: { sql, args } },
    { type: 'close' },
  ])
  if (res?.type === 'error') throw new Error(res.error?.message || 'Query error.')
  return res?.response?.result
}

await query(
  'CREATE TABLE IF NOT EXISTS __turso_migrations (name text PRIMARY KEY NOT NULL, applied_at text NOT NULL)',
)
const existingResult = await query('SELECT name FROM __turso_migrations')
const applied = new Set((existingResult?.rows || []).map((row) => row[0]?.value))

const drizzleDir = path.resolve('drizzle')
const files = fs
  .readdirSync(drizzleDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()

let count = 0
for (const file of files) {
  if (applied.has(file)) {
    console.log(`Skipping ${file} (already applied)`)
    continue
  }
  const raw = fs.readFileSync(path.join(drizzleDir, file), 'utf8')
  const sqls = raw
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean)
  const steps = sqls.map((sql) => ({ sql, args: [] }))
  steps.push({
    sql: 'INSERT INTO __turso_migrations(name, applied_at) VALUES(?, ?)',
    args: [
      { type: 'text', value: file },
      { type: 'text', value: new Date().toISOString() },
    ],
  })
  await execBatch(steps)
  console.log(`Applied ${file}`)
  count++
}

console.log(count ? `Applied ${count} migration(s) to Turso.` : 'Turso schema is up to date.')
