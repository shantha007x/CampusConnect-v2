function tursoPipelineUrl(rawUrl) {
  const normalized = String(rawUrl || '')
    .trim()
    .replace(/^(libsql|turso):\/\//i, 'https://')
    .replace(/\/+$/, '')
  let parsed
  try {
    parsed = new URL(normalized)
  } catch {
    throw new Error('Invalid TURSO_DATABASE_URL.')
  }
  if (!['https:', 'http:'].includes(parsed.protocol))
    throw new Error('Invalid TURSO_DATABASE_URL protocol.')
  return normalized + '/v2/pipeline'
}
function encodeTursoArg(value) {
  if (value === null || value === undefined) return { type: 'null' }
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' }
  if (typeof value === 'bigint') return { type: 'integer', value: value.toString() }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { type: 'null' }
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value }
  }
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
    let binary = ''
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
    return { type: 'blob', base64: btoa(binary) }
  }
  return { type: 'text', value: String(value) }
}
function decodeTursoCell(cell) {
  if (!cell || cell.type === 'null') return null
  if (cell.type === 'integer' || cell.type === 'float') return Number(cell.value)
  if (cell.type === 'blob') return cell.base64
  return cell.value
}
function decodeTursoResult(result) {
  const cols = result?.cols || []
  const rows = (result?.rows || []).map((row) => {
    const obj = {}
    for (let i = 0; i < cols.length; i++) obj[cols[i].name] = decodeTursoCell(row[i])
    return obj
  })
  return {
    results: rows,
    meta: {
      changes: result?.affected_row_count ?? 0,
      last_insert_rowid:
        result?.last_insert_rowid === null || result?.last_insert_rowid === undefined
          ? null
          : Number(result.last_insert_rowid),
    },
  }
}
function createTursoDB(rawUrl, authToken) {
  const endpoint = tursoPipelineUrl(rawUrl)
  if (endpoint.startsWith('https://') && !authToken)
    throw new Error('TURSO_AUTH_TOKEN is required for remote Turso databases.')
  const headers = { 'Content-Type': 'application/json' }
  if (authToken) headers.Authorization = `Bearer ${authToken}`
  async function pipeline(requests) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) throw new Error(`Turso request failed (HTTP ${res.status}).`)
    const data = await res.json()
    if (!Array.isArray(data?.results)) throw new Error('Invalid Turso response.')
    return data.results
  }
  async function executeOne(stmtObj) {
    const [res] = await pipeline([
      { type: 'execute', stmt: stmtObj },
      { type: 'close' },
    ])
    if (res?.type === 'error') throw new Error(res.error?.message || 'Database error.')
    return decodeTursoResult(res?.response?.result)
  }
  function makeStatement(sql, bound = []) {
    return {
      _stmt: () => ({ sql, args: bound.map(encodeTursoArg) }),
      bind(...args) {
        return makeStatement(sql, args)
      },
      async first() {
        const { results } = await executeOne(this._stmt())
        return results[0] ?? null
      },
      async all() {
        const { results, meta } = await executeOne(this._stmt())
        return { results, meta }
      },
      async run() {
        const { meta } = await executeOne(this._stmt())
        return { meta }
      },
    }
  }
  return {
    prepare(sql) {
      return makeStatement(sql)
    },
    async batch(statements) {
      if (!statements.length) return []
      const n = statements.length
      const commitStep = n + 1
      const steps = [
        { stmt: { sql: 'BEGIN IMMEDIATE', args: [] } },
        ...statements.map((s, i) => ({
          stmt: s._stmt(),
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
      if (res?.type === 'error') throw new Error(res.error?.message || 'Database batch error.')
      const batchResult = res?.response?.result
      const stepErrors = batchResult?.step_errors || []
      const stepResults = batchResult?.step_results || []
      for (let i = 0; i <= commitStep; i++) {
        if (stepErrors[i]) throw new Error(stepErrors[i].message || 'Database batch error.')
      }
      return statements.map((_, i) => decodeTursoResult(stepResults[i + 1]))
    },
  }
}
function cleanEnv(value) {
  return String(value ?? '')
    .trim()
    .replace(/^(['"])([\s\S]*)\1$/, '$2')
    .trim()
}
function resolveDB(env) {
  const tursoUrl = cleanEnv(env?.TURSO_DATABASE_URL)
  const tursoToken = cleanEnv(env?.TURSO_AUTH_TOKEN)
  if (tursoUrl) return createTursoDB(tursoUrl, tursoToken)
  if (env?.DB) return env.DB
  throw new Error('Database not configured.')
}
// AVS Engineering College, Salem — https://avsenggcollege.ac.in/ (Departments)
const campusDepartments = [
  ['AI & DS', 'Artificial Intelligence and Data Science'],
  ['IT', 'Information Technology'],
  ['BME', 'Biomedical Engineering'],
  ['CSE', 'Computer Science and Engineering'],
  ['CSE (AI & ML)', 'Computer Science and Engineering (AI & ML)'],
  ['ECE', 'Electronics and Communication Engineering'],
  ['EEE', 'Electrical and Electronics Engineering'],
  ['MECH', 'Mechanical Engineering'],
  ['CIVIL', 'Civil Engineering'],
  ['MBA', 'Master of Business Administration'],
  ['MCA', 'Master of Computer Applications'],
]
function departmentList(rows) {
  const departments = rows.map(row => row.code === 'Ai25' && row.name === 'Ai'
    ? { ...row, code: campusDepartments[0][0], name: campusDepartments[0][1] }
    : row)
  for (const [code, name] of campusDepartments) {
    if (!departments.some(d => d.name.toLowerCase() === name.toLowerCase()))
      departments.push({ id: 'avs-' + code.toLowerCase().replace(/[^a-z]/g, ''), name, code })
  }
  return departments.sort((a,b) => a.name.localeCompare(b.name))
}
const ownerHash =
  '47040ee89c6e23e0d41fd28bc9ca7a4b932af0428fc02fad96104faf0e744c73'
const DEFAULT_GOOGLE_CLIENT_ID =
  '742596362232-qaqcu984028po8rhpvsvr8olilsuvmbb.apps.googleusercontent.com'
const googleCertCache = new Map()
const roles = ['student', 'faculty', 'organiser', 'admin']
const uuid = () => crypto.randomUUID()
const iso = () => new Date().toISOString()
function assert(ok, message = 'Access denied.', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
function b64urlBytes(str) {
  const pad = '='.repeat((4 - (String(str).length % 4)) % 4)
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/') + pad
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
async function fetchGoogleJwks(jwksUrl, force = false) {
  const now = Date.now()
  const cached = googleCertCache.get(jwksUrl)
  if (!force && cached && cached.expires > now) return cached.keys
  const res = await fetch(jwksUrl, { signal: AbortSignal.timeout(8000) })
  assert(res.ok, 'Google sign-in verification is unavailable.', 503)
  const data = await res.json()
  assert(Array.isArray(data?.keys) && data.keys.length > 0, 'Google sign-in keys unavailable.', 503)
  const maxAgeMatch = /max-age=(\d+)/i.exec(res.headers.get('cache-control') || '')
  const ttl = Math.min(Math.max(Number(maxAgeMatch?.[1] || 3600), 60), 86400) * 1000
  googleCertCache.set(jwksUrl, { expires: now + ttl, keys: data.keys })
  return data.keys
}
async function verifyGoogleCredential(credential, env) {
  assert(typeof credential === 'string', 'Invalid Google sign-in token.', 401)
  const parts = credential.split('.')
  assert(parts.length === 3, 'Invalid Google sign-in token.', 401)
  const [rawHeader, rawPayload, rawSig] = parts
  const decoder = new TextDecoder()
  let header, payload
  try {
    header = JSON.parse(decoder.decode(b64urlBytes(rawHeader)))
    payload = JSON.parse(decoder.decode(b64urlBytes(rawPayload)))
  } catch {
    assert(false, 'Invalid Google sign-in token.', 401)
  }
  assert(
    header?.alg === 'RS256' && typeof header?.kid === 'string',
    'Invalid Google sign-in token header.',
    401,
  )
  const jwksUrl =
    cleanEnv(env?.GOOGLE_JWKS_URL) || 'https://www.googleapis.com/oauth2/v3/certs'
  let keys = await fetchGoogleJwks(jwksUrl)
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA')
  if (!jwk) {
    keys = await fetchGoogleJwks(jwksUrl, true)
    jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA')
  }
  assert(jwk && jwk.n && jwk.e, 'Google sign-in key not recognized.', 401)
  let verified = false
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlBytes(rawSig),
      new TextEncoder().encode(rawHeader + '.' + rawPayload),
    )
  } catch {
    verified = false
  }
  assert(verified, 'Google sign-in verification failed.', 401)
  const clientId = cleanEnv(env?.GOOGLE_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID
  const nowSec = Math.floor(Date.now() / 1000)
  assert(
    payload?.iss === 'https://accounts.google.com' ||
      payload?.iss === 'accounts.google.com',
    'Invalid Google token issuer.',
    401,
  )
  assert(payload?.aud === clientId, 'Google token does not match this app.', 401)
  assert(
    Number.isFinite(payload?.exp) && payload.exp > nowSec,
    'Google sign-in token expired. Try again.',
    401,
  )
  assert(
    !payload?.nbf || (Number.isFinite(payload.nbf) && payload.nbf <= nowSec + 60),
    'Google sign-in token is not yet valid.',
    401,
  )
  assert(payload?.email_verified === true, 'Verify your Google email address first.', 401)
  const googleEmail =
    typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : ''
  assert(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(googleEmail),
    'Google account email is invalid.',
    401,
  )
  assert(typeof payload?.sub === 'string' && payload.sub.length > 0, 'Invalid Google account.', 401)
  return {
    sub: payload.sub,
    email: googleEmail,
    name: typeof payload?.name === 'string' ? payload.name.trim().slice(0, 90) : '',
  }
}
function input(v, n = 150) {
  assert(
    typeof v === 'string' && v.trim() && v.length <= n,
    'Check required fields.',
    422,
  )
  return v.trim()
}
const digest = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)),
    ),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('')
async function passwordProof(password, salt, stored) {
  const raw = new TextEncoder()
  const material = await crypto.subtle.importKey(
    'raw',
    raw.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: raw.encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    material,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify'],
  )
  const context = raw.encode('CampusConnect password v1')
  if (stored)
    return crypto.subtle.verify(
      'HMAC',
      key,
      Uint8Array.from(atob(stored), (c) => c.charCodeAt(0)),
      context,
    )
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.sign('HMAC', key, context)),
    ),
  )
}
function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    assert(false, 'Invalid path.', 400)
  }
}
function profile(a, depts = []) {
  if (!a) return null
  const { identity, login_email, ...u } = a
  const department = u.department_id
    ? depts.find((d) => d.id === u.department_id) || null
    : null
  return {
    ...u,
    email: login_email || u.email,
    is_active: !!u.is_active,
    department: department
      ? { id: department.id, name: department.name, code: department.code }
      : null,
  }
}
function details(b, role) {
  const full_name = input(b.full_name, 90),
    academic_year = ['faculty','organiser','admin'].includes(role) ? 0 : Number(b.academic_year || 0)
  assert(
    full_name.length >= 2 &&
      Number.isInteger(academic_year) &&
      academic_year >= 0 &&
      academic_year <= 4,
    'Check name and academic year.',
    422,
  )
  return [full_name, academic_year || null]
}
async function handle(req, env) {
  const url = new URL(req.url),
    path = url.pathname.slice(4),
    method = req.method
  const standalone = env?.STANDALONE_AUTH === '1'
  const ownerEmail = String(env?.OWNER_EMAIL || '').trim().toLowerCase()
  const identity = req.headers.get('oai-authenticated-user-id'),
    email = req.headers
      .get('oai-authenticated-user-email')
      ?.trim()
      .toLowerCase()
  if (!standalone)
    assert(identity && email, 'Sign in with ChatGPT to continue.', 401)
  const write = method !== 'GET'
  if (write)
    assert(
      req.headers.get('X-Campus') === '1' &&
        (!req.headers.has('Origin') ||
          req.headers.get('Origin') === url.origin),
      'Invalid origin.',
    )
  const raw = write ? await req.text() : ''
  assert(raw.length < 90000, 'Request too large.', 413)
  let b = {}
  if (raw) {
    try {
      b = JSON.parse(raw)
    } catch {
      assert(false, 'Invalid JSON.', 400)
    }
  }
  assert(
    b && typeof b === 'object' && !Array.isArray(b),
    'Invalid request.',
    400,
  )
  const db = resolveDB(env)
  const stmt = (sql, ...args) =>
    args.length ? db.prepare(sql).bind(...args) : db.prepare(sql)
  const first = (...args) => stmt(...args).first(),
    all = async (...args) => (await stmt(...args).all()).results,
    run = (...args) => stmt(...args).run()
  const sessionToken = req.headers.get('X-Campus-Session') || ''
  const sessionHash = await digest(sessionToken)
  const current = () => {
    if (standalone) {
      if (!sessionToken) return null
      return first(
        'SELECT a.*, c.login_email FROM accounts a JOIN credentials c ON c.member=a.id JOIN selections s ON a.id=s.member WHERE a.is_active=1 AND s.expires>? AND s.session_hash=?',
        Date.now(),
        sessionHash,
      )
    }
    return first(
      'SELECT a.*, c.login_email FROM accounts a JOIN credentials c ON c.member=a.id JOIN selections s ON a.id=s.member AND a.identity=s.identity WHERE a.identity=? AND a.is_active=1 AND s.expires>? AND s.session_hash=?',
      identity,
      Date.now(),
      sessionHash,
    )
  }
  const catalog = (kind) =>
    all('SELECT id,name,code FROM catalog WHERE kind=? ORDER BY name', kind)
  const departmentsForCampus = async () => departmentList(await catalog('departments'))
  const randomContactId = () => {
    const n = new Uint32Array(1)
    crypto.getRandomValues(n)
    return String(100000 + (n[0] % 900000))
  }
  const ensureContactId = async (account) => {
    if (!account) return null
    if (account.contact_id && /^\d{6}$/.test(account.contact_id)) return account.contact_id
    for (let i = 0; i < 12; i++) {
      const candidate = randomContactId()
      try {
        const res = await run(
          'UPDATE accounts SET contact_id=? WHERE id=? AND (contact_id IS NULL OR length(contact_id) != 6)',
          candidate,
          account.id,
        )
        if (res.meta.changes === 1) {
          account.contact_id = candidate
          return candidate
        }
        const row = await first('SELECT contact_id FROM accounts WHERE id=?', account.id)
        if (row?.contact_id) {
          account.contact_id = row.contact_id
          return row.contact_id
        }
      } catch (err) {
        if (!/unique constraint/i.test(String(err))) throw err
      }
    }
    throw new Error('Could not assign contact ID.')
  }
  const userProfile = async (account) => {
    if (!account) return null
    await ensureContactId(account)
    return profile(account, await departmentsForCampus())
  }
  if (method === 'GET' && path === '/auth/me')
    return { user: await userProfile(await current()) }
  if (method === 'POST' && path === '/auth/logout') {
    if (standalone) {
      if (sessionToken)
        await run('DELETE FROM selections WHERE session_hash=?', sessionHash)
    } else {
      await run(
        'DELETE FROM selections WHERE identity=? AND session_hash=?',
        identity,
        sessionHash,
      )
    }
    return { ok: true }
  }
  if (method === 'POST' && path === '/auth/google') {
    const role = b.role
    assert(roles.includes(role), 'Choose a valid role.', 422)
    const g = await verifyGoogleCredential(b.credential, env)
    const getGoogleMember = () =>
      first(
        `SELECT a.* FROM accounts a JOIN credentials c ON c.member=a.id
         WHERE c.login_email=? AND a.role=?
         LIMIT 1`,
        g.email,
        role,
      )
    let member = await getGoogleMember()
    if (!member) {
      const hasProfile =
        typeof b.college === 'string' &&
        b.college.trim().length > 0 &&
        typeof b.department_name === 'string' &&
        b.department_name.trim().length > 0 &&
        (role !== 'student' || Number(b.academic_year) >= 1)
      if (!hasProfile) {
        return {
          needsProfile: true,
          email: g.email,
          name: g.name,
          role,
        }
      }
      const [name, year] = details(
        { ...b, full_name: b.full_name || g.name },
        role,
      )
      assert(role !== 'student' || year, 'Select your academic year.', 422)
      const college = input(b.college, 160),
        dept = input(b.department_name, 120),
        id = uuid(),
        salt = uuid(),
        verifier = await passwordProof(uuid() + uuid(), salt)
      const preApproved =
        role === 'student' ||
        (role === 'admin' &&
          (standalone
            ? !!ownerEmail && g.email === ownerEmail
            : (await digest(email)) === ownerHash))
      const accountIdentity = standalone ? id : identity
      const accountEmail = standalone ? g.email : email
      try {
        await db.batch([
          stmt(
            `INSERT INTO accounts(id,identity,email,role,full_name,academic_year,is_active,created_at,college,department_name)
             SELECT ?,?,?,?,?,?,
               CASE
                 WHEN ? = 1 THEN 1
                 WHEN ? = 'admin' AND NOT EXISTS (SELECT 1 FROM accounts WHERE role = 'admin') THEN 1
                 ELSE 0
               END,
               ?,?,?`,
            id,
            accountIdentity,
            accountEmail,
            role,
            name,
            year,
            preApproved ? 1 : 0,
            role,
            iso(),
            college,
            dept,
          ),
          stmt(
            'INSERT INTO credentials(member,login_email,role,salt,verifier) VALUES(?,?,?,?,?)',
            id,
            g.email,
            role,
            salt,
            verifier,
          ),
        ])
      } catch (err) {
        if (!/unique constraint/i.test(String(err))) throw err
      }
      member = await getGoogleMember()
      assert(member, 'Could not complete Google sign-in. Try again.', 409)
    }
    assert(!member.suspended, 'Access suspended. Contact your administrator.')
    if (!member.is_active) return { pending: true }
    const session = uuid() + uuid()
    const sessionIdentity = standalone ? 'member:' + member.id : identity
    await run(
      'INSERT INTO selections(identity,member,expires,session_hash) VALUES(?,?,?,?) ON CONFLICT(identity) DO UPDATE SET member=excluded.member,expires=excluded.expires,session_hash=excluded.session_hash',
      sessionIdentity,
      member.id,
      Date.now() + 8 * 3600000,
      await digest(session),
    )
    return { user: await userProfile({ ...member, login_email: g.email }), session }
  }
  if (method === 'POST' && ['/auth/login', '/auth/register'].includes(path)) {
    const role = b.role
    assert(roles.includes(role), 'Choose a valid role.', 422)
    const loginEmail = input(b.email, 254).toLowerCase()
    assert(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail),
      'Enter a valid email address.',
      422,
    )
    assert(
      typeof b.password === 'string' &&
        b.password.length > 0 &&
        b.password.length <= 128,
      'Enter a password of up to 128 characters.',
      422,
    )
    const getMember = () =>
      standalone
        ? first(
            `SELECT a.* FROM accounts a JOIN credentials c ON c.member=a.id
             WHERE c.login_email=? AND a.role=?
             LIMIT 1`,
            loginEmail,
            role,
          )
        : first(
            `SELECT a.* FROM accounts a LEFT JOIN credentials c ON c.member=a.id
             WHERE a.identity=? AND a.role=? AND
               (a.role = 'admin' OR c.login_email=? OR c.member IS NULL)
             ORDER BY c.member IS NULL LIMIT 1`,
            identity,
            role,
            loginEmail,
          )
    let member = await getMember()
    const credential =
      member &&
      (await first('SELECT * FROM credentials WHERE member=?', member.id))
    const invalid = 'Check the selected role, email and password.'
    // A repeated sign-up can resume only after the usual password and approval checks.
    const repeat = path === '/auth/register' && credential?.login_email === loginEmail
    if (path === '/auth/login' || repeat) {
      assert(member, 'No registration for this role on this account. Check your role or choose Sign up.')
      assert(
        credential,
        'Choose Sign up once for this role to register your email and password.',
        409,
      )
      const now = Date.now(),
        cutoff = now - 900000
      const attempt = await run(
        'UPDATE credentials SET attempts=CASE WHEN window_start<? THEN 1 ELSE attempts+1 END, window_start=CASE WHEN window_start<? THEN ? ELSE window_start END WHERE member=? AND (attempts<10 OR window_start<?)',
        cutoff,
        cutoff,
        now,
        member.id,
        cutoff,
      )
      assert(
        attempt.meta.changes,
        'Too many attempts. Try again in 15 minutes.',
        429,
      )
      const valid = await passwordProof(
        b.password,
        credential.salt,
        credential.verifier,
      )
      assert(valid && credential.login_email === loginEmail,
        repeat ? 'Already registered. Enter the password originally used for this email.' : invalid,
        repeat ? 409 : 403)
      assert(!member.suspended, 'Access suspended. Contact your administrator.')
      if (repeat && !member.is_active) return { pending: true }
      await run('UPDATE credentials SET attempts=0 WHERE member=?', member.id)
      assert(member.is_active, 'This role is awaiting administrator approval.')
    } else {
      assert(
        b.password.trim().length >= 10,
        'Use at least 10 characters for your password.',
        422,
      )
      assert(
        !credential,
        'This staff role already has an account. Log in using the original email for this role.',
        409,
      )
      // Only the authenticated identity can enroll its own passwordless role.
      // The hosting email is separate from the user-selected login address.
      const salt = uuid(),
        verifier = await passwordProof(b.password, salt),
        id = member?.id || uuid()
      const save = stmt(
        'INSERT INTO credentials(member,login_email,role,salt,verifier) VALUES(?,?,?,?,?)',
        id,
        loginEmail,
        role,
        salt,
        verifier,
      )
      const changes = []

      const [name, year] = details(b, role)
      assert(role !== 'student' || year, 'Select your academic year.', 422)
      const college = input(b.college, 160),
        dept = input(b.department_name, 120)
      if (member) {
        changes.push(
          stmt(
            'UPDATE accounts SET full_name=?,academic_year=?,college=?,department_name=? WHERE id=? AND identity=? AND role=?',
            name,
            year,
            college,
            dept,
            id,
            identity,
            role,
          ),
        )
      } else {
        const preApproved =
          role === 'student' ||
          (role === 'admin' &&
            (standalone
              ? !!ownerEmail && loginEmail === ownerEmail
              : (await digest(email)) === ownerHash))
        const accountIdentity = standalone ? id : identity
        const accountEmail = standalone ? loginEmail : email
        changes.push(
          stmt(
            `INSERT INTO accounts(id,identity,email,role,full_name,academic_year,is_active,created_at,college,department_name)
             SELECT ?,?,?,?,?,?,
               CASE
                 WHEN ? = 1 THEN 1
                 WHEN ? = 'admin' AND NOT EXISTS (SELECT 1 FROM accounts WHERE role = 'admin') THEN 1
                 ELSE 0
               END,
               ?,?,?`,
            id,
            accountIdentity,
            accountEmail,
            role,
            name,
            year,
            preApproved ? 1 : 0,
            role,
            iso(),
            college,
            dept,
          ),
        )
      }
      try {
        await db.batch([...changes, save])
      } catch (err) {
        if (/unique constraint/i.test(String(err)))
          assert(false, 'This email and role are already registered.', 409)
        throw err
      }
      member = await getMember()
      if (!member.is_active) return { pending: true }
    }
    const session = uuid() + uuid()
    const sessionIdentity = standalone ? 'member:' + member.id : identity
    await run(
      'INSERT INTO selections(identity,member,expires,session_hash) VALUES(?,?,?,?) ON CONFLICT(identity) DO UPDATE SET member=excluded.member,expires=excluded.expires,session_hash=excluded.session_hash',
      sessionIdentity,
      member.id,
      Date.now() + 8 * 3600000,
      await digest(session),
    )
    return { user: await userProfile({ ...member, login_email: loginEmail }), session }
  }
  const me = await current()
  assert(me, 'Please log in.', 401)
  const admin = me.role === 'admin',
    staff = me.role !== 'student'
  const get = method === 'GET',
    post = method === 'POST'
  if (path === '/auth/profile' && method === 'PUT') {
    const [name, year] = details(b, me.role)
    assert(me.role !== 'student' || year, 'Select your academic year.', 422)
    await run(
      'UPDATE accounts SET full_name=?, academic_year=?,college=?,department_name=? WHERE id=?',
      name,
      year,
      input(b.college, 160),
      input(b.department_name, 120),
      me.id,
    )
    return { user: await userProfile(await current()) }
  }
  if (path.startsWith('/admin/')) assert(admin)
  const requests = () => all(`SELECT a.id, a.full_name, a.role, a.created_at, a.department_id,
      a.department_name, a.college, c.login_email AS email
      FROM accounts a JOIN credentials c ON c.member=a.id AND c.role=a.role
      WHERE a.is_active=0 AND a.suspended=0 AND a.role IN ('faculty','organiser')
      ORDER BY a.created_at DESC`)
  if (path === '/admin/requests' && get) return { requests: await requests() }
  if (path === '/admin/faculty-count' && post) {
    const count = b.count
    if (count === null) {
      await run('DELETE FROM institution_stats WHERE id=1')
    } else {
      assert(Number.isSafeInteger(count) && count >= 0, 'Enter a non-negative whole number.', 422)
      await run(
        'INSERT INTO institution_stats(id,faculty_count) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET faculty_count=excluded.faculty_count',
        count,
      )
    }
    return { count }
  }
  if (path === '/admin/users' && get) {
    const depts = await departmentsForCampus()
    return {
      users: (
        await all(`SELECT a.id, a.full_name, a.role, a.is_active, a.suspended, a.department_id,
                         a.department_name, a.academic_year, a.college, a.contact_id, a.created_at,
                         c.login_email AS email
                    FROM accounts a
                    LEFT JOIN credentials c ON c.member = a.id AND c.role = a.role
                   ORDER BY a.is_active, a.created_at DESC`)
      ).map((u) => profile(u, depts)),
    }
  }
  if (path.startsWith('/admin/users/') && method === 'DELETE') {
    const id = safeDecode(path.split('/').pop()),
      a = await first('SELECT * FROM accounts WHERE id=?', id)
    assert(a, 'Account not found.', 404)
    assert(a.id !== me.id, 'You cannot delete your own account.', 400)
    if (a.role === 'admin')
      assert(
        standalone
          ? !ownerEmail || me.login_email === ownerEmail
          : (await digest(email)) === ownerHash,
        'Only the site owner may delete administrators.',
      )
    await db.batch([
      stmt(
        'DELETE FROM registrations WHERE program_id IN (SELECT id FROM programs WHERE owner=?)',
        id,
      ),
      stmt('DELETE FROM registrations WHERE member=?', id),
      stmt('DELETE FROM programs WHERE owner=?', id),
      stmt('DELETE FROM posts WHERE authorId=?', id),
      stmt(
        "DELETE FROM posts WHERE kind='Messages' AND (audience LIKE ? OR audience LIKE ?)",
        id + ':%',
        '%:' + id,
      ),
      stmt('DELETE FROM selections WHERE member=?', id),
      stmt('DELETE FROM credentials WHERE member=?', id),
      stmt('DELETE FROM accounts WHERE id=?', id),
    ])
    return { ok: true }
  }
  if (path.startsWith('/admin/membership/') && post) {
    const id = safeDecode(path.split('/').pop()),
      a = await first('SELECT * FROM accounts WHERE id=?', id)
    assert(
      a && a.id !== me.id && typeof b.approve === 'boolean' &&
        (standalone || a.identity !== identity || ['faculty','organiser'].includes(a.role)),
      'Another administrator must review this request.',
    )
    if (a.role === 'admin')
      assert(
        standalone
          ? !ownerEmail || me.login_email === ownerEmail
          : (await digest(email)) === ownerHash,
        'Only the site owner may approve administrators.',
      )
    let department = a.department_id
    if (b.approve && ['faculty','organiser'].includes(a.role)) {
      department = b.department_id || department
      assert((await departmentsForCampus()).some(d => d.id === department), 'Select a department to approve this account.', 422)
    }
    await db.batch([
      stmt('UPDATE accounts SET is_active=?,suspended=?,department_id=? WHERE id=?',
        b.approve ? 1 : 0, b.approve ? 0 : 1, department, id),
      stmt('DELETE FROM selections WHERE member=?', id),
    ])
    return { ok: true }
  }
  if (path === '/admin/catalog' && post) {
    assert(['departments', 'categories'].includes(b.kind), 'Invalid list.', 422)
    const name = input(b.name, 100)
    const code = input(b.code, 18)
    if (b.kind === 'departments') {
      assert(/\p{L}/u.test(name) && /[a-z0-9]/i.test(code), 'Enter a valid department name and code.', 422)
      const options = await departmentsForCampus()
      const match = options.find(d => d.name.toLowerCase() === name.toLowerCase())
      if (match) return { ok: true, item: match }
      assert(!options.some(d => d.code?.toLowerCase() === code.toLowerCase()), 'Department code already exists.', 409)
    } else {
      const options = await catalog('categories')
      const match = options.find(c => c.name.toLowerCase() === name.toLowerCase())
      if (match) return { ok: true, item: match }
    }
    const item = await first(
      'INSERT INTO catalog(id,kind,name,code) VALUES(?,?,?,?) ON CONFLICT(kind,name) DO UPDATE SET name=excluded.name RETURNING id,name,code',
      uuid(), b.kind, name, code,
    )
    return { ok: true, item }
  }
  if (path === '/admin/assign' && post) {
    assert((await departmentsForCampus()).some(d => d.id === b.department_id))
    const result = await run(
      'UPDATE accounts SET department_id=? WHERE id=?',
      b.department_id,
      input(b.id),
    )
    assert(result.meta.changes === 1, 'Account not found.', 404)
    return { ok: true }
  }
  const ALL_DEPARTMENTS = { id: 'all-departments', code: 'ALL', name: 'All Departments' }
  const depts = await departmentsForCampus(),
    cats = await catalog('categories')
  if (path === '/categories' && get) return { categories: cats }
  const rows = await all(
    "SELECT p.*,a.full_name FROM programs p JOIN accounts a ON p.owner=a.id WHERE p.status != 'Deleted' ORDER BY p.created_at DESC LIMIT 500",
  )
  const roster = await all("SELECT r.* FROM registrations r JOIN programs p ON p.id=r.program_id WHERE p.status != 'Deleted' ORDER BY r.created,r.id")
  const count = (id) => roster.filter((r) => r.program_id === id).length
  const programs = rows.map((r) => {
    const v = JSON.parse(r.data)
    const isAllDepts = v.department_id === ALL_DEPARTMENTS.id
    return {
      ...v,
      id: r.id,
      status: r.status,
      creator_name: r.full_name,
      created_by: r.owner,
      created_at: r.created_at,
      ...(admin ? { enrollment_count: count(r.id) } : {}),
      registered_count: Math.min(count(r.id), v.capacity),
      sessions: v.sessions || [],
      sessions_count: (v.sessions || []).length,
      department_name: isAllDepts
        ? ALL_DEPARTMENTS.name
        : depts.find((x) => x.id === v.department_id)?.name,
      department_code: isAllDepts
        ? ALL_DEPARTMENTS.code
        : depts.find((x) => x.id === v.department_id)?.code,
      category_name: cats.find((x) => x.id === v.category_id)?.name,
    }
  })
  const published = programs
    .filter((x) => x.status === 'Registration open')
    .map(({ review_note, ...p }) => p)
  const mine = roster
    .filter((r) => r.member === me.id)
    .map((r) => {
      const p = published.find((p) => p.id === r.program_id)
      if (!p) return null
      const index = roster
        .filter((i) => i.program_id === r.program_id)
        .findIndex((i) => i.id === r.id)
      return {
        ...r,
        status: index < p.capacity ? 'registered' : 'waitlisted',
        program_title: p.title,
        start_date: p.start_date,
        format: p.format,
        venue: p.venue,
        department_name: p.department_name,
        registration_link: p.registration_link || null,
      }
    })
    .filter(Boolean)
  if (path.startsWith('/registrations')) {
    assert(me.role === 'student')
    if (get && path === '/registrations/my') return { registrations: mine }
    if (get && path.startsWith('/registrations/program/'))
      return {
        registration:
          mine.find((r) => r.program_id === safeDecode(path.split('/').pop())) || null,
      }
    if (post && path === '/registrations') {
      const p = published.find((p) => p.id === b.program_id)
      assert(
        p &&
          Date.parse(p.start_date) > Date.now() &&
          (!p.registration_deadline ||
            Date.parse(p.registration_deadline) > Date.now()),
        'Registration closed.',
        409,
      )
      const id = uuid()
      const result = await run(
        "INSERT OR IGNORE INTO registrations(id,member,program_id,created) SELECT ?,?,id,? FROM programs WHERE id=? AND status='Registration open'",
        id,
        me.id,
        iso(),
        p.id,
      )
      assert(result.meta.changes, 'Already registered or registration closed.', 409)
      const index = (
        await all(
          'SELECT id FROM registrations WHERE program_id=? ORDER BY created,id',
          p.id,
        )
      ).findIndex((r) => r.id === id)
      return {
        registration: {
          id,
          status: index < p.capacity ? 'registered' : 'waitlisted',
          registration_link: p.registration_link || null,
        },
      }
    }
    if (method === 'DELETE') {
      const r = mine.find((r) => r.id === safeDecode(path.split('/').pop()))
      assert(r && Date.parse(r.start_date) > Date.now())
      await run(
        'DELETE FROM registrations WHERE member=? AND id=?',
        me.id,
        r.id,
      )
      return { ok: true }
    }
  }
  const members = await all(
    'SELECT department_id,role,count(*) AS total FROM accounts WHERE is_active=1 GROUP BY department_id,role',
  )
  const num = (d, r) =>
    members.find((a) => a.department_id === d.id && a.role === r)?.total || 0
  const departments = depts.map((d) => ({
    ...d,
    faculty_count: num(d, 'faculty'),
    student_count: num(d, 'student'),
    program_count: published.filter((p) => p.department_id === d.id).length,
  }))
  if (path === '/departments' && get) return { departments }
  if (path.startsWith('/departments/') && get) {
    const deptId = safeDecode(path.split('/').pop())
    if (deptId === ALL_DEPARTMENTS.id) {
      const allPrograms = published.filter((p) => p.department_id === ALL_DEPARTMENTS.id)
      return {
        department: {
          ...ALL_DEPARTMENTS,
          faculty_count: members.filter((a) => a.role === 'faculty').reduce((s, a) => s + a.total, 0),
          student_count: members.filter((a) => a.role === 'student').reduce((s, a) => s + a.total, 0),
          program_count: allPrograms.length,
        },
        programs: allPrograms,
        faculty: [],
      }
    }
    const department = departments.find((d) => d.id === deptId)
    assert(department, 'Unknown department.', 404)
    return {
      department,
      programs: published.filter((p) => p.department_id === department.id),
      faculty: [],
    }
  }
  if (path === '/programs' && get) {
    const q = url.searchParams
    let list = published.filter(
      (p) =>
        ['format', 'department', 'category'].every(
          (k) => !q.get(k) || q.get(k) === p[k === 'format' ? k : k + '_id'],
        ) &&
        [p.title, p.description, p.department_name, p.category_name]
          .join(' ')
          .toLowerCase()
          .includes((q.get('search') || '').toLowerCase()),
    )
    if (q.get('sort') === 'popular')
      list.sort(
        (a, b) =>
          b.registered_count - a.registered_count ||
          Date.parse(a.start_date) - Date.parse(b.start_date),
      )
    else if (q.get('sort') !== 'recent')
      list.sort((a, b) => Date.parse(a.start_date) - Date.parse(b.start_date))
    return { programs: list }
  }
  if (path === '/programs/my' && get) {
    assert(staff)
    return { programs: programs.filter((p) => admin || p.created_by === me.id) }
  }
  if (path.startsWith('/programs/') || path === '/programs') {
    const [, _, rawId, action, extra] = path.split('/'),
      id = rawId ? safeDecode(rawId) : rawId,
      p = programs.find((x) => x.id === id)
    assert(!extra, 'Invalid program path.', 404)
    const allowed = staff && (admin || p?.created_by === me.id)
    if (get) {
      assert(id && !action, 'Invalid program path.', 404)
      const program = allowed ? p : published.find((x) => x.id === id)
      assert(program, 'Program unavailable.', 404)
      return { program }
    }
    assert(staff && (!id || allowed))
    if (id) assert(p, 'Unknown program.', 404)
    if (action === 'review' && post) {
      assert(
        admin &&
          p.status === 'Submitted' &&
          ['approve', 'reject'].includes(b.decision),
      )
      const status = b.decision === 'approve' ? 'Registration open' : 'Rejected'
      const result = await run(
        "UPDATE programs SET status=?,data=json_set(data,'$.review_note',?) WHERE id=? AND status='Submitted'",
        status,
        String(b.note || '').slice(0, 500),
        id,
      )
      assert(result.meta.changes === 1, 'Program changed. Refresh the list.', 409)
      return { program: { ...p, status } }
    }
    assert(!id || (admin && method === 'DELETE') || ['Draft', 'Rejected'].includes(p.status))
    if (action === 'submit' && post) {
      const result = await run(
        "UPDATE programs SET status='Submitted' WHERE id=? AND status IN ('Draft','Rejected')",
        id,
      )
      assert(result.meta.changes === 1, 'Program changed or cannot be submitted. Refresh the list.', 409)
      return { ok: true }
    }
    if (id && method === 'DELETE') {
      assert(path === '/programs/' + id, 'Invalid program path.', 404)
      const result = admin
        ? await run("UPDATE programs SET status='Deleted' WHERE id=? AND status=?", id, p.status)
        : await run(
            "DELETE FROM programs WHERE id=? AND owner=? AND status IN ('Draft','Rejected')",
            id, me.id,
          )
      assert(result.meta.changes === 1, 'Program changed or cannot be deleted. Refresh the list.', 409)
      return { ok: true }
    }
    assert(!action, 'Invalid program path.', 404)
    assert((!id && post) || (id && method === 'PUT'))
    if (id && b.expected_updated_at && b.expected_updated_at !== p.updated_at)
      assert(false, 'Program was updated elsewhere. Reload and try again.', 409)
    assert(
      admin ||
        (me.department_id &&
          (me.department_id === b.department_id ||
            b.department_id === ALL_DEPARTMENTS.id)),
    )
    const data = {
      title: input(b.title),
      description: input(b.description, 10000),
      updated_at: iso(),
    }
    for (const k of [
      'category_id',
      'department_id',
      'format',
      'venue',
      'start_date',
      'end_date',
      'registration_deadline',
      'registration_link',
      'learning_objectives',
      'prerequisites',
      'eligibility',
      'trainer_name',
      'contact_details',
    ])
      data[k] = typeof b[k] === 'string' ? b[k] : null
    if (data.registration_link !== null) {
      const link = data.registration_link.trim()
      if (!link) {
        data.registration_link = null
      } else {
        assert(link.length <= 1000, 'Registration link is too long (max 1000 characters).', 422)
        let parsed
        try {
          parsed = new URL(link)
        } catch {
          assert(false, 'Enter a valid registration link starting with https:// or http://.', 422)
        }
        assert(
          ['https:', 'http:'].includes(parsed.protocol),
          'Registration link must start with https:// or http://.',
          422,
        )
        data.registration_link = parsed.href
      }
    }
    assert(
      !data.format || ['On campus', 'Online', 'Hybrid'].includes(data.format),
      'Choose a valid format.',
      422,
    )
    data.faculty_count = b.faculty_count === undefined ? (p?.faculty_count ?? null) : b.faculty_count
    assert(
      data.faculty_count === null || (Number.isSafeInteger(data.faculty_count) && data.faculty_count >= 0),
      'Faculty count must be a whole number of 0 or more.',
      422,
    )
    data.capacity = Number(b.capacity)
    assert(
      Number.isInteger(data.capacity) &&
        data.capacity > 0 &&
        data.capacity <= 100000 &&
        Number.isFinite(Date.parse(data.start_date)) &&
        (data.department_id === ALL_DEPARTMENTS.id ||
          depts.some((d) => d.id === data.department_id)) &&
        cats.some((c) => c.id === data.category_id),
      'Check department, category, date and capacity.',
      422,
    )
    if (data.end_date) {
      assert(
        Number.isFinite(Date.parse(data.end_date)) &&
          Date.parse(data.end_date) >= Date.parse(data.start_date),
        'End date cannot be before the start date.',
        422,
      )
    }
    if (data.registration_deadline) {
      assert(
        Number.isFinite(Date.parse(data.registration_deadline)) &&
          Date.parse(data.registration_deadline) < Date.parse(data.start_date),
        'Registration deadline must be before the start date.',
        422,
      )
    }
    data.sessions = Array.isArray(b.sessions)
      ? b.sessions.map((s) => {
          const start_time = input(s.start_time)
          const end_time = input(s.end_time)
          const toMinutes = (t) => {
            const m = /^(\d{1,2}):(\d{2})$/.exec(t)
            return m ? Number(m[1]) * 60 + Number(m[2]) : null
          }
          const startMin = toMinutes(start_time)
          const endMin = toMinutes(end_time)
          assert(
            startMin !== null && endMin !== null
              ? endMin > startMin
              : end_time > start_time,
            'Session end time must be after its start time.',
            422,
          )
          return {
            id: uuid(),
            title: input(s.title),
            start_time,
            end_time,
            session_date: input(s.session_date),
            venue: typeof s.venue === 'string' ? s.venue.trim().slice(0, 150) : '',
            trainer_name: typeof s.trainer_name === 'string' ? s.trainer_name.trim().slice(0, 150) : '',
          }
        })
      : []
    const key = id || uuid()
    if (id) {
      const result = await run(
        "UPDATE programs SET data=? WHERE id=? AND status IN ('Draft','Rejected')",
        JSON.stringify(data),
        id,
      )
      assert(result.meta.changes === 1, 'Program changed or cannot be edited. Refresh the list.', 409)
    } else
      await run(
        "INSERT INTO programs VALUES(?,?,'Draft',?,?)",
        key,
        me.id,
        JSON.stringify(data),
        iso(),
      )
    return { program: { ...data, id: key } }
  }
  if (path === '/admin/overview' && get) {
    const a = await all('SELECT role FROM accounts WHERE is_active=1'),
      n = (r) => a.filter((x) => x.role === r).length
    const pending_programs = programs.filter((p) => p.status === 'Submitted')
    return {
      stats: {
        users: a.length,
        students: n('student'),
        admins: n('admin'),
        faculty: n('faculty'),
        reported_faculty: (await first('SELECT faculty_count FROM institution_stats WHERE id=1'))?.faculty_count ?? null,
        organisers: n('organiser'),
        departments: depts.length,
        total_programs: programs.length,
        live_programs: published.length,
        pending_programs: pending_programs.length,
        registrations: roster.length,
      },
      pending_programs,
    }
  }
  if (path === '/campus/insights' && get) {
    assert(admin)
    return {
      totals: [
        {
          name: 'account',
          count: (await first('SELECT count(*) AS n FROM accounts')).n,
        },
        { name: 'program', count: rows.length },
      ],
      logs: [],
    }
  }
  if (path === '/campus/search' && get) return { hits: [] }
  if (path === '/campus/calendar' && get)
    return {
      events: published.map((p) => ({
        ...p,
        department: { name: p.department_name },
        registrations: mine.filter((r) => r.program_id === p.id),
      })),
    }
  if (path === '/campus/ask' && post) {
    const question = input(b.question, 600)
    const needle = question.toLowerCase()
    const events = published.filter((p) =>
      [p.title, p.description, p.department_name, p.category_name, p.venue]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
    const fallback = {
      events,
      answer: 'Local program search · ' + events.length + ' results',
    }
    const apiKey = env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY
    if (!b.consent || !apiKey) return fallback
    const model = env?.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const baseUrl = (env?.GEMINI_API_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
    const contextPrograms = (events.length ? events : published).slice(0, 15).map((p) => ({
      title: p.title,
      department: p.department_name || '',
      category: p.category_name || '',
      format: p.format || '',
      venue: p.venue || '',
      start_date: p.start_date || '',
      seats_left: Math.max(0, (p.capacity || 0) - (p.registered_count || 0)),
      description: String(p.description || '').slice(0, 300),
    }))
    try {
      const res = await fetch(
        `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You are the CampusConnect assistant. Answer concisely using only the provided published campus programs. Never invent programs, dates, or venues. If none match, say so clearly.',
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Question: ${question}\n\nPublished programs:\n${JSON.stringify(contextPrograms)}`,
                  },
                ],
              },
            ],
          }),
        },
      )
      if (!res.ok) return { ...fallback, answer: fallback.answer + ' (AI provider unavailable)' }
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((part) => part?.text || '')
        .join('')
        .trim()
      if (!text) return fallback
      return { events, answer: text }
    } catch {
      return { ...fallback, answer: fallback.answer + ' (AI provider unavailable)' }
    }
  }
  const personal = ['Skills', 'Projects', 'Applications', 'Resume', 'Timetable']
  const official = [
    'Announcements',
    'Resources',
    'Assignments',
    'Opportunities',
    'Map',
  ]
  const board = async (kind, peer) => {
    let audience = 'campus'
    if (personal.includes(kind)) audience = me.id
    else if (kind === 'Department') {
      assert(me.department_id, 'Department required.')
      audience = me.department_id
    } else if (kind === 'Messages') {
      const peerId = input(peer)
      const target = await first(
        'SELECT id FROM accounts WHERE (contact_id=? OR id=?) AND is_active=1',
        peerId,
        peerId,
      )
      assert(target, 'No active user found with that Contact ID.', 404)
      audience = [me.id, target.id].sort().join(':')
    } else
      assert(
        [
          ...official,
          'Community',
          'Marketplace',
          'Lost and found',
          'Study groups',
          'Clubs',
        ].includes(kind),
      )
    return audience
  }
  const entries = (kind, audience) =>
    all(
      'SELECT p.*,a.full_name,a.contact_id AS author_contact_id FROM posts p JOIN accounts a ON p.authorId=a.id WHERE p.kind=? AND p.audience=? ORDER BY p.created DESC LIMIT 100',
      kind,
      audience,
    )
  if (path.startsWith('/campus/entries/')) {
    const key = safeDecode(path.split('/').pop())
    if (method === 'DELETE') {
      const existing = await first('SELECT id, authorId, kind FROM posts WHERE id=?', key)
      assert(existing, 'Entry not found.', 404)
      const canModerate = admin && !['Messages', 'Department', ...personal].includes(existing.kind)
      assert(existing.authorId === me.id || canModerate)
      await run('DELETE FROM posts WHERE id=?', key)
      return { ok: true }
    }
    if (method === 'PUT') {
      const result = await run(
        'UPDATE posts SET title=?,body=? WHERE id=? AND authorId=?',
        input(b.title),
        input(b.body, 5000),
        key,
        me.id,
      )
      if (!result.meta.changes) {
        const existing = await first('SELECT id FROM posts WHERE id=?', key)
        assert(existing, 'Entry not found.', 404)
        assert(false)
      }
      return { ok: true }
    }
    const audience = await board(key, b.peer || url.searchParams.get('peer'))
    if (get) {
      const rows = await entries(key, audience)
      const assigned = new Map()
      for (const row of rows) {
        if (!row.author_contact_id || !/^\d{6}$/.test(row.author_contact_id)) {
          if (!assigned.has(row.authorId))
            assigned.set(
              row.authorId,
              await ensureContactId({ id: row.authorId, contact_id: row.author_contact_id }),
            )
          row.author_contact_id = assigned.get(row.authorId)
        }
      }
      return {
        items: rows.map((i) => ({
          ...i,
          author: { full_name: i.full_name },
        })),
      }
    }
    assert(
      post && (!official.includes(key) || staff) && (key !== 'Map' || admin),
    )
    assert(!b.file, 'Images are unavailable on this deployment.', 422)
    await run(
      'INSERT INTO posts VALUES(?,?,?,?,?,?,?)',
      uuid(),
      me.id,
      key,
      audience,
      input(b.title),
      input(b.body, 5000),
      iso(),
    )
    return { ok: true }
  }
  if (path === '/campus/career' && get) {
    const career = { Certificates: [] }
    for (const k of [...personal, 'Opportunities'])
      career[k] = await entries(k, await board(k))
    return { career }
  }

  if (get && path === '/campus/notifications' && admin)
    return { items: (await requests()).map(r => ({
      id: r.id, created: r.created_at, approval: true,
      text: r.full_name + ' requested ' + (r.role === 'faculty' ? 'Staff' : 'Organiser') + ' access.',
    })) }
  if (get && path === '/campus/notifications')
    return {
      items: mine.map((r) => ({
        id: r.id,
        created: r.created,
        read: true,
        text: r.program_title + ' · ' + r.status,
      })),
    }
  if (get && path === '/campus/attendance') return { rows: [] }
  assert(false, 'This feature is unavailable on this deployment.', 501)
}
export async function api(req, env) {
  let data,
    status = 200
  try {
    data = await handle(req, env)
  } catch (e) {
    status = e.status || 500
    const rawMsg = String(e?.message || '')
    if (!e.status) console.error('API error:', rawMsg || e)
    const safeDbMsg =
      rawMsg === 'Database not configured.' ||
      rawMsg === 'TURSO_AUTH_TOKEN is required for remote Turso databases.' ||
      rawMsg === 'Invalid TURSO_DATABASE_URL.' ||
      rawMsg === 'Invalid TURSO_DATABASE_URL protocol.' ||
      /^Turso request failed \(HTTP \d{3}\)\.$/.test(rawMsg)
    data = {
      message: e.status
        ? e.message
        : safeDbMsg
          ? rawMsg
          : 'Database unavailable. Try again.',
    }
  }
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
