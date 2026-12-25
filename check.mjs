import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import app from './dist/server/index.js'
const db = new DatabaseSync(':memory:')
for (const f of fs
  .readdirSync('drizzle')
  .filter((f) => f.endsWith('.sql'))
  .sort())
  db.exec(fs.readFileSync('drizzle/' + f, 'utf8'))
const DB = {
  prepare(sql) {
    const q = db.prepare(sql)
    let values = []
    return {
      bind(...a) {
        values = a
        return this
      },
      run() {
        return { meta: q.run(...values) }
      },
      all() {
        return { results: q.all(...values) }
      },
      first() {
        return q.get(...values)
      },
    }
  },
  batch(a) {
    return a.map((x) => x.run())
  },
}
const sessions = new Map()
const secret = crypto.randomUUID()
async function call(actor, path, body, status = 200, method) {
  const headers = { 'X-Campus': '1', Origin: 'https://test.local' }
  if (sessions.has(actor)) headers['X-Campus-Session'] = sessions.get(actor)
  if (body && ['auth/register', 'auth/login'].includes(path))
    body = {
      college: 'Test College',
      department_name: 'AI',
      email: actor + '@example.invalid',
      password: secret,
      ...body,
    }
  if (actor)
    Object.assign(headers, {
      'oai-authenticated-user-id': actor,
      'oai-authenticated-user-email': actor + '@example.invalid',
    })
  const res = await app.fetch(
    new Request('https://test.local/api/' + path, {
      headers,
      method: method || (body ? 'POST' : 'GET'),
      body: body ? JSON.stringify(body) : undefined,
    }),
    { DB },
  )
  const data = await res.json()
  assert.equal(res.status, status, path + ' ' + JSON.stringify(data))
  if (data.session) sessions.set(actor, data.session)
  return data
}
await call(null, 'auth/me', null, 401)
assert.deepEqual(await call('a', 'auth/me'), { user: null })
await call('a', 'auth/login', { role: 'guest' }, 422)
await call('a', 'admin/users', null, 401)
for (const missing of [
  'college',
  'department_name',
  'email',
  'password',
  'full_name',
  'academic_year',
]) {
  await call(
    'a',
    'auth/register',
    {
      role: 'student',
      full_name: 'Valid Name',
      academic_year: 3,
      [missing]: '',
    },
    422,
  )
}
await call('a', 'auth/register', { role: 'student', full_name: 'Valid Name', academic_year: 5 }, 422)
db.exec(
  "INSERT INTO accounts(id,identity,email,role,full_name,is_active,created_at) VALUES ('old','legacy','legacy@example.invalid','student','Existing',1,'2026')",
)
await call('legacy', 'auth/login', { role: 'student' }, 409)
const older = { role: 'student', full_name: 'Existing', academic_year: 2 }
await call('legacy', 'auth/setup', older, 401)
const enrolled = { ...older, email: 'Campus.ID@example.invalid' }
assert.equal((await call('legacy', 'auth/register', enrolled)).user.id, 'old')
assert.equal((await call('legacy', 'auth/me')).user.email, enrolled.email.toLowerCase())
await call('legacy', 'auth/logout', {})
assert.equal((await call('legacy', 'auth/me')).user, null)
await call('legacy', 'auth/login', { role: 'student' }, 403)
await call('legacy', 'auth/login', { ...enrolled, password: secret+'x' }, 403)
await call('other', 'auth/login', enrolled, 403)
await call('legacy', 'auth/register', {...enrolled, password:secret+'bad'}, 409)
assert.equal((await call('legacy', 'auth/login', enrolled)).user.id, 'old')
assert.equal((await call('legacy', 'auth/me')).user.id, 'old')
const a = await call('a', 'auth/register', {
  email: 'college@example.invalid',
  role: 'student',
  full_name: 'Test Student',
  academic_year: 3,
})
assert.equal(a.user.role, 'student')
assert.equal(a.user.college, 'Test College')
assert.equal(a.user.department_name, 'AI')
assert.equal(a.user.academic_year, 3)
assert.ok(!JSON.stringify(a).includes(secret))
sessions.delete('a')
assert.deepEqual(await call('a', 'auth/me'), { user: null })
sessions.set('a', a.session)
await call('a', 'admin/users', null, 403)
await call('a', 'auth/logout', {})
assert.deepEqual(await call('a', 'auth/me'), { user: null })
await call(
  'a',
  'auth/login',
  { role: 'student', password: 'WrongPassword' },
  403,
)
await call(
  'a',
  'auth/login',
  { role: 'student', email: 'wrong@example.invalid' },
  403,
)
await call('a', 'auth/login', { role: 'faculty' }, 403)
await call('b', 'auth/login', { role: 'student' }, 403)
await call('a', 'auth/login', { role: 'student' }, 403)
await call(
  'a',
  'auth/login',
  {
    role: 'student',
    email: 'college@example.invalid',
    password: 'IncorrectPassword',
  },
  403,
)
assert.equal(
  (
    await call('a', 'auth/login', {
      role: 'student',
      email: 'college@example.invalid',
    })
  ).user.id,
  a.user.id,
)
const second = {role:'student', full_name:'Second Student', academic_year:2, password:secret+'two'}
const b2 = await call('a','auth/register',second)
assert.notEqual(b2.user.id,a.user.id)
assert.equal((await call('a','auth/me')).user.id,b2.user.id)
await call('a','auth/logout',{})
await call('a','auth/register',{...second,password:secret},409)
assert.equal((await call('a','auth/me')).user,null)
const repeated = await call('a','auth/register',{...second,email:'A@example.invalid',full_name:'Overwrite'})
assert.equal(repeated.user.id,b2.user.id)
assert.equal(repeated.user.full_name,second.full_name)
await call('a','auth/logout',{})
await call('a','auth/login',{role:'student'},403)
assert.equal((await call('a','auth/login',second)).user.id,b2.user.id)
await call('a','auth/logout',{})
assert.equal((await call('a','auth/login',{role:'student',email:'college@example.invalid'})).user.id,a.user.id)
for (const role of ['faculty', 'admin', 'organiser']) {
  const r = await call(role, 'auth/register', {
    role,
    full_name: 'Approval test',
  })
  if (role === 'admin') {
    assert.equal(r.user.is_active, true)
    assert.ok(r.session)
    await call(role, 'auth/register', { role, email: 'second@example.invalid', full_name: 'Other' }, 409)
    await call(role, 'auth/logout', {})
    assert.equal((await call(role, 'auth/login', { role })).user.is_active, true)
    const secondAdmin = await call('admin-two', 'auth/register', {
      role: 'admin',
      email: 'admin-two@example.invalid',
      full_name: 'Second Admin',
    })
    assert.equal(secondAdmin.pending, true)
    await call('admin-two', 'auth/login', { role: 'admin' }, 403)
  } else {
    assert.equal(r.pending, true)
    await call(role, 'auth/login', { role }, 403)
  }
}
db.exec("UPDATE accounts SET is_active=1 WHERE id=(SELECT id FROM accounts WHERE identity='admin-two')")
await call('admin', 'auth/login', { role: 'admin' })
const overview = async () => (await call('admin', 'admin/overview')).stats
const original = await overview()
assert.equal(original.reported_faculty, null)
await call('a', 'admin/faculty-count', {count: 8}, 403)
for (const count of [-1, 1.5, '4', undefined]) {
  await call('admin', 'admin/faculty-count', {count}, 422)
}
for (const count of [31, 0, 28, null]) {
  await call('admin', 'admin/faculty-count', {count})
  const current = await overview()
  assert.equal(current.reported_faculty, count)
  assert.equal(current.faculty, original.faculty)
  assert.equal(current.users, original.users)
}
const list = await call('admin', 'admin/users')
const directoryEmail = id => list.users.find(user => user.id === id).email
assert.equal(directoryEmail(a.user.id), 'college@example.invalid')
assert.equal(directoryEmail(b2.user.id), 'a@example.invalid')
assert.equal(directoryEmail('old'), 'campus.id@example.invalid')
for (const row of list.users) {
  for (const field of ['identity', 'verifier', 'salt', 'login_email']) assert.ok(!(field in row))
}
for (const user of list.users.filter((u) => !u.is_active)) {
  await call('admin', 'admin/membership/' + user.id, { approve: true, department_id:'avs-cse' })
  await call(user.role, 'auth/login', { role: user.role })
}
await call('a','admin/requests',null,403)
for (const role of ['faculty','organiser']) {
  const fields = {role, email:role+'-new@example.invalid', full_name:'New member', academic_year:3}
  assert.equal((await call('admin','auth/register',fields)).pending,true)
  await call('admin','auth/login',fields,403)
  const inbox = (await call('admin','campus/notifications')).items
  assert.equal(inbox.length,1)
  const [request] = (await call('admin','admin/requests')).requests
  assert.equal(request.id,inbox[0].id)
  const route = 'admin/membership/'+request.id
  await call('a',route,{approve:true,department_id:'avs-cse'},403)
  await call('admin',route,{approve:true},422)
  await call('admin',route,{approve:true,department_id:'avs-cse'})
  assert.equal((await call('admin','admin/requests')).requests.length,0)
  await call('admin','auth/logout',{})
  const approved = (await call('admin','auth/login',fields)).user
  assert.equal(approved.role,role)
  assert.equal(approved.academic_year,null)
  assert.equal(approved.department_id,'avs-cse')
  await call('admin','programs/my')
  await call('admin','admin/requests',null,403)
  await call('admin','auth/logout',{})
  await call('admin','auth/login',{role:'admin'})
  await call('admin',route,{approve:false})
  await call('admin','auth/login',fields,403)
  assert.equal((await call('admin','admin/requests')).requests.length,0)
}
db.exec("INSERT INTO catalog(id,kind,name,code) VALUES('old-ai','departments','Ai','Ai25')")
const departments = (await call('admin','departments')).departments
assert.equal(departments.length,11)
assert.equal(new Set(departments.map(d => d.id)).size,11)
assert.equal(departments.find(d=>d.id==='old-ai').code,'AI & DS')
assert.ok(!departments.some(d=>d.name==='Ai'))
await call('admin','admin/catalog',{kind:'departments',name:'---',code:'---'},422)
const cse = departments.find(d=>d.code==='CSE')
await call('admin','admin/assign',{id:a.user.id,department_id:cse.id})
for (const kind of ['departments', 'categories']) {
  const entry = {kind, name:kind, code:'CC'}
  await call('a','admin/catalog',entry,403)
  const {item} = await call('admin','admin/catalog',entry)
  assert.ok(item.id)
  assert.equal((await call('admin','admin/catalog',entry)).item.id,item.id)
  const options = (await call('admin',kind))[kind]
  assert.equal(options.length,kind === 'departments' ? 12 : 1)
  assert.ok(options.some(o=>o.id===item.id))
}
const fields = {
  title: 'Event',
  description: 'Details',
  capacity: 1,
  start_date: '2099-10-01',
  department_id: cse.id,
  category_id: (await call('admin', 'categories')).categories[0].id,
}
for (const faculty_count of [-1, 1.5, '5']) {
  await call('admin', 'programs', {...fields, faculty_count}, 422)
}
const { program } = await call('admin', 'programs', {...fields, faculty_count: 5})
const path = 'programs/' + program.id
const readCount = async () => (await call('admin', path)).program.faculty_count
assert.equal(await readCount(), 5)
assert.equal((await call('admin',path)).program.department_name, cse.name)
for (const faculty_count of [0, null, 3]) {
  await call('admin', path, {...fields, faculty_count}, 200, 'PUT')
  assert.equal(await readCount(), faculty_count)
}
await call('admin', path, fields, 200, 'PUT')
assert.equal(await readCount(), 3)
assert.equal((await overview()).reported_faculty, null)
await call('admin', 'programs', { ...fields, registration_link: 'javascript:alert(1)' }, 422)
await call('admin', 'programs/' + program.id, { ...fields, registration_link: 'https://forms.gle/campus123' }, 200, 'PUT')
const allDeptProgram = (await call('admin', 'programs', { ...fields, department_id: 'all-departments', title: 'Campus Hackathon' })).program
assert.equal(allDeptProgram.department_id, 'all-departments')
assert.equal((await call('admin', 'programs/' + allDeptProgram.id)).program.department_name, 'All Departments')
assert.equal((await call('admin', 'programs/' + allDeptProgram.id)).program.department_code, 'ALL')
assert.equal((await call('a', 'departments/all-departments')).department.code, 'ALL')
assert.equal((await call('a', 'departments')).departments.length, 12)
await call('admin', 'programs/' + allDeptProgram.id, null, 200, 'DELETE')
await call('admin', 'programs/' + program.id + '/submit', {})
await call('admin', 'programs/' + program.id + '/review', {
  decision: 'approve',
})
const regRes = await call('a', 'registrations', { program_id: program.id })
assert.equal(regRes.registration.registration_link, 'https://forms.gle/campus123')
const myRegs = (await call('a', 'registrations/my')).registrations
assert.equal(myRegs.length, 1)
assert.equal(myRegs[0].registration_link, 'https://forms.gle/campus123')
await call('a', path, null, 403, 'DELETE')
await call('faculty', path, null, 403, 'DELETE')
await call('admin', path + '/review', null, 404, 'DELETE')
await call('admin', path, null, 200, 'DELETE')
await call('admin', path, null, 404, 'DELETE')
await call('a', path, null, 404)
await call('a', 'registrations', {program_id: program.id}, 409)
assert.equal((await call('a', 'registrations/my')).registrations.length, 0)
assert.equal((await call('a', 'campus/calendar')).events.length, 0)
assert.equal(db.prepare('SELECT count(*) AS n FROM registrations WHERE program_id=?').get(program.id).n, 1)
assert.equal((await overview()).registrations, 0)
for (const submit of [false,true]) {
  const created = await call('admin','programs',fields)
  const url = 'programs/' + created.program.id
  if (submit) await call('admin',url+'/submit',{})
  await call('admin',url,null,200,'DELETE')
}
assert.equal((await call('admin','programs/my')).programs.length,0)
assert.equal((await overview()).total_programs,0)
// Regression checks for profile department, suspended flag, catalog dedupe, and validation
await call('a', 'auth/profile', { full_name: 'Test Student', college: 'Test College', department_name: 'AI' }, 422, 'PUT')
const meA = (await call('a', 'auth/me')).user
assert.equal(meA.department?.id, cse.id)
assert.equal(meA.department?.code, cse.code)
assert.equal(meA.department?.name, cse.name)
const adminUsers = (await call('admin', 'admin/users')).users
assert.equal(adminUsers.find(u => u.id === a.user.id).department?.id, cse.id)
assert.equal(adminUsers.find(u => u.id === a.user.id).suspended, 0)
assert.ok(adminUsers.some(u => u.suspended === 1))
await call('admin', 'admin/assign', { id: 'missing-id', department_id: cse.id }, 404)
const catLower = await call('admin', 'admin/catalog', { kind: 'categories', name: 'CATEGORIES', code: 'CAT' })
assert.equal(catLower.item.id, (await call('admin', 'categories')).categories[0].id)
// Regression checks for program metadata, trainer_name, optimistic lock, validation, and sort=popular
const p1 = (await call('admin', 'programs', {
  ...fields,
  title: 'Older Popular',
  format: 'On campus',
  start_date: '2099-05-01T10:00Z',
  sessions: [{ title: 'Intro', session_date: '2099-05-01', start_time: '10:00', end_time: '11:00', trainer_name: 'Dr. Rao' }],
})).program
const p1Full = (await call('admin', 'programs/' + p1.id)).program
assert.equal(p1Full.sessions_count, 1)
assert.equal(p1Full.department_code, cse.code)
assert.equal(p1Full.sessions[0].trainer_name, 'Dr. Rao')
await call('admin', 'programs/' + p1.id, { ...fields, expected_updated_at: 'stale' }, 409, 'PUT')
await call('admin', 'programs/' + p1.id + '/extra', null, 404)
await call('admin', 'programs', { ...fields, format: 'Invalid' }, 422)
await call('admin', 'programs', { ...fields, end_date: '2099-01-01' }, 422)
await call('admin', 'programs', { ...fields, registration_deadline: '2099-12-01' }, 422)
await call('admin', 'programs', { ...fields, capacity: 100001 }, 422)
await call('admin', 'programs', { ...fields, sessions: [{ title: 'Bad', session_date: '2099-10-01', start_time: '12:00', end_time: '10:00' }] }, 422)
const p2 = (await call('admin', 'programs', { ...fields, title: 'Earlier Unpopular', start_date: '2099-04-01T10:00Z' })).program
for (const id of [p1.id, p2.id]) {
  await call('admin', 'programs/' + id + '/submit', {})
  await call('admin', 'programs/' + id + '/review', { decision: 'approve' })
}
await call('a', 'registrations', { program_id: p1.id })
const popular = (await call('a', 'programs?sort=popular')).programs
assert.equal(popular[0].id, p1.id)
// Regression checks for campus entries moderation, trimming, and error handling
await call('a', 'campus/entries/Community', { title: 'Hello', body: 'World' })
const [postItem] = (await call('a', 'campus/entries/Community')).items
assert.match(meA.contact_id, /^\d{6}$/)
assert.equal(postItem.author_contact_id, meA.contact_id)
await call('faculty', 'campus/entries/' + postItem.id, null, 403, 'DELETE')
await call('faculty', 'campus/entries/' + postItem.id, { title: 'X', body: 'Y' }, 403, 'PUT')
await call('admin', 'campus/entries/' + postItem.id, null, 200, 'DELETE')
await call('admin', 'campus/entries/' + postItem.id, null, 404, 'DELETE')
await call('admin', 'campus/entries/%E0%A4%A', null, 400)
const facultyUser = (await call('faculty', 'auth/me')).user
assert.match(facultyUser.contact_id, /^\d{6}$/)
assert.notEqual(facultyUser.contact_id, meA.contact_id)
await call('a', 'campus/entries/Messages', { title: 'Hi', body: 'There', peer: ' ' + facultyUser.contact_id + ' ' })
const dmByCode = (await call('a', 'campus/entries/Messages?peer=' + facultyUser.contact_id)).items
const dmByUuid = (await call('a', 'campus/entries/Messages?peer=' + facultyUser.id)).items
assert.equal(dmByCode.length, 1)
assert.equal(dmByUuid.length, 1)
const missingDm = await call('a', 'campus/entries/Messages?peer=000000', null, 404)
assert.match(missingDm.message, /Contact ID/)
assert.equal(dmByCode[0].id, dmByUuid[0].id)
for (const p of ['login', 'register', 'dashboard/student', '']) {
  const res = await app.fetch(new Request('https://test.local/' + p), { DB })
  assert.match(await res.text(), /CampusConnect/)
}
// Verify Turso HTTP (/v2/pipeline) backend + scripts/migrate-turso.mjs end-to-end
const http = await import('node:http')
const { execFile } = await import('node:child_process')
const { promisify } = await import('node:util')
const execFileAsync = promisify(execFile)
const tursoDb = new DatabaseSync(':memory:')
const tursoToken = 'turso-test-token'
const decodeArg = (arg) => {
  if (!arg || arg.type === 'null') return null
  if (arg.type === 'integer') return Number(arg.value)
  if (arg.type === 'float') return Number(arg.value)
  if (arg.type === 'blob') return Buffer.from(arg.base64, 'base64')
  return arg.value
}
const encodeCell = (val) => {
  if (val === null || val === undefined) return { type: 'null' }
  if (typeof val === 'number')
    return Number.isInteger(val)
      ? { type: 'integer', value: String(val) }
      : { type: 'float', value: val }
  if (typeof val === 'bigint') return { type: 'integer', value: val.toString() }
  if (val instanceof Uint8Array)
    return { type: 'blob', base64: Buffer.from(val).toString('base64') }
  return { type: 'text', value: String(val) }
}
const execTursoStmt = (stmt) => {
  const args = (stmt.args || []).map(decodeArg)
  const sql = stmt.sql.trim()
  const returnsRows = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)
  const q = tursoDb.prepare(sql)
  if (returnsRows) {
    const rawRows = q.all(...args)
    const cols = rawRows.length
      ? Object.keys(rawRows[0]).map((name) => ({ name, decltype: null }))
      : []
    const rows = rawRows.map((r) => cols.map((c) => encodeCell(r[c.name])))
    return { cols, rows, affected_row_count: 0, last_insert_rowid: null }
  }
  const meta = q.run(...args)
  return {
    cols: [],
    rows: [],
    affected_row_count: Number(meta.changes || 0),
    last_insert_rowid: meta.lastInsertRowid ?? null,
  }
}
const evalCond = (cond, stepResults, stepErrors) => {
  if (!cond) return true
  if (cond.type === 'ok') return stepResults[cond.step] != null
  if (cond.type === 'error') return stepErrors[cond.step] != null
  if (cond.type === 'not') return !evalCond(cond.cond, stepResults, stepErrors)
  if (cond.type === 'and') return cond.conds.every((c) => evalCond(c, stepResults, stepErrors))
  if (cond.type === 'or') return cond.conds.some((c) => evalCond(c, stepResults, stepErrors))
  return false
}
const tursoServer = http.createServer(async (req, res) => {
  assert.equal(req.url, '/v2/pipeline')
  assert.equal(req.headers.authorization, `Bearer ${tursoToken}`)
  const chunks = []
  for await (const c of req) chunks.push(c)
  const { requests } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const results = requests.map((r) => {
    if (r.type === 'close') return { type: 'ok', response: { type: 'close' } }
    if (r.type === 'execute') {
      try {
        return { type: 'ok', response: { type: 'execute', result: execTursoStmt(r.stmt) } }
      } catch (e) {
        return { type: 'error', error: { message: e.message } }
      }
    }
    if (r.type === 'batch') {
      const step_results = []
      const step_errors = []
      for (const step of r.batch.steps) {
        if (!evalCond(step.condition, step_results, step_errors)) {
          step_results.push(null)
          step_errors.push(null)
          continue
        }
        try {
          step_results.push(execTursoStmt(step.stmt))
          step_errors.push(null)
        } catch (e) {
          step_results.push(null)
          step_errors.push({ message: e.message })
        }
      }
      return { type: 'ok', response: { type: 'batch', result: { step_results, step_errors } } }
    }
    return { type: 'error', error: { message: 'Unsupported request type' } }
  })
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ baton: null, base_url: null, results }))
})
await new Promise((resolve) => tursoServer.listen(0, '127.0.0.1', resolve))
try {
  const tursoUrl = `http://127.0.0.1:${tursoServer.address().port}`
  const tursoEnv = { TURSO_DATABASE_URL: tursoUrl, TURSO_AUTH_TOKEN: tursoToken }
  await execFileAsync('node', ['scripts/migrate-turso.mjs'], {
    env: { ...process.env, ...tursoEnv },
  })
  // Re-run to confirm idempotency
  await execFileAsync('node', ['scripts/migrate-turso.mjs'], {
    env: { ...process.env, ...tursoEnv },
  })
  const tursoCall = async (actor, path, body, status = 200, session) => {
    const headers = {
      'X-Campus': '1',
      Origin: 'https://test.local',
      'oai-authenticated-user-id': actor,
      'oai-authenticated-user-email': actor + '@example.invalid',
    }
    if (session) headers['X-Campus-Session'] = session
    const res = await app.fetch(
      new Request('https://test.local/api/' + path, {
        headers,
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      }),
      tursoEnv,
    )
    const data = await res.json()
    assert.equal(res.status, status, 'turso ' + path + ' ' + JSON.stringify(data))
    return data
  }
  assert.deepEqual(await tursoCall('turso-u', 'auth/me'), { user: null })
  const reg = await tursoCall('turso-u', 'auth/register', {
    role: 'student',
    full_name: 'Turso Student',
    college: 'Test College',
    department_name: 'CSE',
    academic_year: 2,
    email: 'turso@example.invalid',
    password: secret,
  })
  assert.equal(reg.user.full_name, 'Turso Student')
  assert.equal((await tursoCall('turso-u', 'auth/me', null, 200, reg.session)).user.id, reg.user.id)
  // Verify Vercel serverless handler (api/index.js) in STANDALONE_AUTH=1 mode with concurrent users
  const { default: vercelHandler } = await import('./api/index.js')
  const prevUrl = process.env.TURSO_DATABASE_URL
  const prevToken = process.env.TURSO_AUTH_TOKEN
  process.env.TURSO_DATABASE_URL = tursoUrl
  process.env.TURSO_AUTH_TOKEN = tursoToken
  const vercelServer = http.createServer(vercelHandler)
  await new Promise((resolve) => vercelServer.listen(0, '127.0.0.1', resolve))
  try {
    const vPort = vercelServer.address().port
    const vOrigin = 'https://campus-preview.vercel.app'
    const vCall = async (path, body, status = 200, session) => {
      const headers = {
        'X-Campus': '1',
        Origin: vOrigin,
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'campus-preview.vercel.app',
      }
      if (body) headers['Content-Type'] = 'application/json'
      if (session) headers['X-Campus-Session'] = session
      const res = await fetch(`http://127.0.0.1:${vPort}/api/${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
      })
      const data = await res.json()
      assert.equal(res.status, status, 'vercel ' + path + ' ' + JSON.stringify(data))
      return data
    }
    assert.deepEqual(await vCall('auth/me'), { user: null })
    const v1 = await vCall('auth/register', {
      role: 'student',
      full_name: 'Vercel User One',
      college: 'Test College',
      department_name: 'AI',
      academic_year: 1,
      email: 'vercel1@example.invalid',
      password: secret,
    })
    const v2 = await vCall('auth/register', {
      role: 'student',
      full_name: 'Vercel User Two',
      college: 'Test College',
      department_name: 'CSE',
      academic_year: 4,
      email: 'vercel2@example.invalid',
      password: secret,
    })
    // Concurrent sessions must stay isolated
    assert.equal((await vCall('auth/me', null, 200, v1.session)).user.id, v1.user.id)
    assert.equal((await vCall('auth/me', null, 200, v2.session)).user.id, v2.user.id)
    // Pre-existing account registered in hosted mode logs in seamlessly via email+role+password
    const vTurso = await vCall('auth/login', {
      role: 'student',
      email: 'turso@example.invalid',
      password: secret,
    })
    assert.equal(vTurso.user.id, reg.user.id)
    await vCall('auth/logout', {}, 200, v1.session)
    assert.deepEqual(await vCall('auth/me', null, 200, v1.session), { user: null })
    assert.equal((await vCall('auth/me', null, 200, v2.session)).user.id, v2.user.id)
  } finally {
    vercelServer.close()
    if (prevUrl === undefined) delete process.env.TURSO_DATABASE_URL
    else process.env.TURSO_DATABASE_URL = prevUrl
    if (prevToken === undefined) delete process.env.TURSO_AUTH_TOKEN
    else process.env.TURSO_AUTH_TOKEN = prevToken
  }
  // Duplicate email+role on another identity must fail inside batch and roll back cleanly
  await tursoCall(
    'turso-other',
    'auth/register',
    {
      role: 'student',
      full_name: 'Should Rollback',
      college: 'Test College',
      department_name: 'CSE',
      academic_year: 1,
      email: 'turso@example.invalid',
      password: secret,
    },
    409,
  )
  assert.equal(tursoDb.prepare("SELECT count(*) AS n FROM accounts WHERE identity='turso-other'").get().n, 0)
  await tursoCall('turso-u', 'campus/entries/Community', { title: 'Turso Post', body: 'Works' }, 200, reg.session)
  const tursoPosts = (await tursoCall('turso-u', 'campus/entries/Community', null, 200, reg.session)).items
  assert.equal(tursoPosts.length, 1)
  assert.equal(tursoPosts[0].title, 'Turso Post')
  assert.equal((await tursoCall('turso-u', 'departments', null, 200, reg.session)).departments.length, 11)
} finally {
  tursoServer.close()
}
// Verify /campus/ask Gemini integration (consent gating, header auth, and fallback)
let geminiCalls = 0
let geminiStatus = 200
const geminiServer = http.createServer(async (req, res) => {
  geminiCalls++
  assert.equal(req.headers['x-goog-api-key'], 'test-google-key')
  assert.match(req.url, /^\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/)
  res.writeHead(geminiStatus, { 'Content-Type': 'application/json' })
  res.end(
    geminiStatus === 200
      ? JSON.stringify({ candidates: [{ content: { parts: [{ text: 'AI answer from Gemini' }] } }] })
      : JSON.stringify({ error: { message: 'boom' } }),
  )
})
await new Promise((resolve) => geminiServer.listen(0, '127.0.0.1', resolve))
try {
  const geminiBase = `http://127.0.0.1:${geminiServer.address().port}`
  const geminiEnv = { DB, GEMINI_API_KEY: 'test-google-key', GEMINI_API_BASE_URL: geminiBase }
  const askWith = async (body) => {
    const res = await app.fetch(
      new Request('https://test.local/api/campus/ask', {
        method: 'POST',
        headers: {
          'X-Campus': '1',
          Origin: 'https://test.local',
          'Content-Type': 'application/json',
          'oai-authenticated-user-id': 'a',
          'oai-authenticated-user-email': 'a@example.invalid',
          'X-Campus-Session': sessions.get('a'),
        },
        body: JSON.stringify(body),
      }),
      geminiEnv,
    )
    assert.equal(res.status, 200)
    return res.json()
  }
  const noConsent = await askWith({ question: 'Popular', consent: false })
  assert.equal(geminiCalls, 0)
  assert.match(noConsent.answer, /^Local program search/)
  const withConsent = await askWith({ question: 'Popular', consent: true })
  assert.equal(geminiCalls, 1)
  assert.equal(withConsent.answer, 'AI answer from Gemini')
  assert.ok(withConsent.events.length >= 1)
  geminiStatus = 500
  const errFallback = await askWith({ question: 'Popular', consent: true })
  assert.match(errFallback.answer, /AI provider unavailable/)
} finally {
  geminiServer.close()
}
// Verify RS256 Google Sign-In against an in-process JWKS server
const rsaPair = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)
const publicJwk = await crypto.subtle.exportKey('jwk', rsaPair.publicKey)
const b64url = (input) => {
  const bytes = input instanceof Uint8Array ? input : new TextEncoder().encode(input)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const signJwt = async (claims, kid = 'test-key-1') => {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }))
  const payload = b64url(JSON.stringify(claims))
  const data = new TextEncoder().encode(header + '.' + payload)
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', rsaPair.privateKey, data))
  return `${header}.${payload}.${b64url(sig)}`
}
const jwksServer = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' })
  res.end(JSON.stringify({ keys: [{ ...publicJwk, kid: 'test-key-1', use: 'sig', alg: 'RS256' }] }))
})
await new Promise((resolve) => jwksServer.listen(0, '127.0.0.1', resolve))
try {
  const jwksUrl = `http://127.0.0.1:${jwksServer.address().port}/certs`
  const clientId = '742596362232-qaqcu984028po8rhpvsvr8olilsuvmbb.apps.googleusercontent.com'
  const googleEnv = {
    DB,
    STANDALONE_AUTH: '1',
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_JWKS_URL: jwksUrl,
  }
  const gCall = async (path, body, status = 200, session) => {
    const headers = { 'X-Campus': '1', Origin: 'https://test.local' }
    if (body) headers['Content-Type'] = 'application/json'
    if (session) headers['X-Campus-Session'] = session
    const res = await app.fetch(
      new Request('https://test.local/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
      }),
      googleEnv,
    )
    const data = await res.json()
    assert.equal(res.status, status, 'google ' + path + ' ' + JSON.stringify(data))
    return data
  }
  const nowSec = Math.floor(Date.now() / 1000)
  const validClaims = {
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: 'google-sub-101',
    email: 'gstudent@example.invalid',
    email_verified: true,
    name: 'Google Student',
    exp: nowSec + 3600,
    iat: nowSec,
  }
  const validToken = await signJwt(validClaims)
  const badSigToken = validToken.slice(0, -4) + (validToken.endsWith('AAAA') ? 'BBBB' : 'AAAA')
  await gCall('auth/google', { role: 'student', credential: badSigToken }, 401)
  await gCall('auth/google', { role: 'student', credential: await signJwt({ ...validClaims, aud: 'wrong-client' }) }, 401)
  await gCall('auth/google', { role: 'student', credential: await signJwt({ ...validClaims, exp: nowSec - 10 }) }, 401)
  await gCall('auth/google', { role: 'student', credential: await signJwt({ ...validClaims, email_verified: false }) }, 401)
  // First login for a new student requests profile completion
  const needs = await gCall('auth/google', { role: 'student', credential: validToken })
  assert.equal(needs.needsProfile, true)
  assert.equal(needs.email, 'gstudent@example.invalid')
  assert.equal(needs.name, 'Google Student')
  // Completing profile creates active account with 6-digit contact_id
  const created = await gCall('auth/google', {
    role: 'student',
    credential: validToken,
    full_name: 'Google Student',
    college: 'Test College',
    department_name: 'AI & DS',
    academic_year: 2,
  })
  assert.equal(created.user.role, 'student')
  assert.match(created.user.contact_id, /^\d{6}$/)
  assert.equal((await gCall('auth/me', null, 200, created.session)).user.id, created.user.id)
  // Subsequent Google login signs straight into the existing account
  const relogin = await gCall('auth/google', { role: 'student', credential: validToken })
  assert.equal(relogin.user.id, created.user.id)
  // Pre-existing email+password account signs in with matching verified Google email
  const existingToken = await signJwt({
    ...validClaims,
    sub: 'google-sub-existing',
    email: 'college@example.invalid',
    name: 'Existing Student',
  })
  const linked = await gCall('auth/google', { role: 'student', credential: existingToken })
  assert.equal(linked.user.id, meA.id)
  // Admin user directory delete checks (permissions, self-delete guard, cascade cleanup)
  await call('a', 'admin/users/' + created.user.id, null, 403, 'DELETE')
  const adminSelf = (await call('admin', 'auth/me')).user
  await call('admin', 'admin/users/' + adminSelf.id, null, 400, 'DELETE')
  await call('admin', 'admin/users/nonexistent-user', null, 404, 'DELETE')
  // Create a DM between meA and the Google student, then delete the Google student
  await gCall('campus/entries/Messages', { title: 'DM', body: 'Hello', peer: meA.contact_id }, 200, relogin.session)
  assert.equal((await gCall('campus/entries/Messages?peer=' + meA.contact_id, null, 200, relogin.session)).items.length, 1)
  await call('admin', 'admin/users/' + created.user.id, null, 200, 'DELETE')
  assert.equal(db.prepare('SELECT count(*) AS n FROM accounts WHERE id=?').get(created.user.id).n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM credentials WHERE member=?').get(created.user.id).n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM selections WHERE member=?').get(created.user.id).n, 0)
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM posts WHERE kind='Messages' AND (audience LIKE ? OR audience LIKE ?)").get(created.user.id + ':%', '%:' + created.user.id).n,
    0,
  )
} finally {
  jwksServer.close()
}
console.log(
  'Passed role checks, approvals, login, signout, catalog, enrollment, assets, routes, Turso HTTP backend, Gemini assistant and Google Sign-In',
)
