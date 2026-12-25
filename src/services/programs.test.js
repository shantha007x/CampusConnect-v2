import { expect, it } from 'vitest'
import { available, seats, editable, returnPath, localInput, passwordProblem, getStored, setStored, safeExternalUrl } from './programs'
const p = {
  status: 'Registration open',
  capacity: 1,
  registered_count: 1,
  start_date: '2030-02-02T10:00Z',
  registration_deadline: '2030-02-01T10:00Z',
}
it('keeps the waitlist open for full programs until the deadline', () => {
  expect(seats(p)).toBe(0)
  expect(available(p, Date.parse(p.registration_deadline) - 1)).toBe(true)
  expect(available(p, Date.parse(p.registration_deadline))).toBe(false)
  expect(available({ ...p, registration_deadline: null }, Date.parse(p.start_date))).toBe(false)
})
it('preserves the instant through datetime-local and guards invalid dates', () => {
  expect(Date.parse(localInput(p.start_date))).toBe(Date.parse(p.start_date))
  expect(localInput('not-a-date')).toBe('')
  expect(localInput(null)).toBe('')
})
it('only accepts internal dashboard and program destinations', () => {
  for (const path of ['//other.test', '/\\other.test', '/login', null])
    expect(returnPath(path)).toBe('/dashboard')
  expect(returnPath('/programs/abc')).toBe('/programs/abc')
})
it('only allows http and https external registration links', () => {
  expect(safeExternalUrl('https://forms.gle/abc123')).toBe('https://forms.gle/abc123')
  expect(safeExternalUrl(' http://example.com/register ')).toBe('http://example.com/register')
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com', 'not-a-url', '', null])
    expect(safeExternalUrl(bad)).toBeNull()
})
it('gates editing by status, user and department', () => {
  const draft = { status: 'Draft', department_id: 'a', created_by: 'me' }
  const user = { id: 'me', role: 'faculty', department_id: 'a' }
  expect(editable(draft, user)).toBe(true)
  expect(editable(draft, { ...user, department_id: 'b' })).toBe(false)
  expect(editable({ ...draft, status: 'Submitted' }, { role: 'admin' })).toBe(false)
})
it('checks confirmation, composition and byte length', () => {
  expect(passwordProblem('Validpass1', 'Validpass1')).toBeUndefined()
  for (const pw of ['abc', 'abcdefgh', 'a1' + 'தமிழ்'.repeat(8)]) expect(passwordProblem(pw, pw)).toBeTruthy()
  expect(passwordProblem('Validpass1', 'Validpass2')).toBeTruthy()
})
it('handles unavailable localStorage without throwing', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('blocked')
    },
  })
  try {
    expect(getStored('ccLang', 'en-IN')).toBe('en-IN')
    expect(() => setStored('ccLang', 'ta-IN')).not.toThrow()
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc)
    else delete globalThis.localStorage
  }
})
