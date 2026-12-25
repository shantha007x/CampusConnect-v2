export const formats = ['On campus', 'Online', 'Hybrid']
export const published = ['Registration open', 'Registration closed', 'Ongoing', 'Completed']
export const editable = (program, user) =>
  ['Draft', 'Rejected'].includes(program.status) &&
  (user.role === 'admin' ||
    (program.created_by === user.id &&
      (user.department_id === program.department_id || program.department_id === 'all-departments')))
export const available = (p, now = Date.now()) =>
  p.status === 'Registration open' &&
  Date.parse(p.start_date) > now &&
  (!p.registration_deadline || Date.parse(p.registration_deadline) > now)
export const seats = (p) => Math.max(0, p.capacity - p.registered_count)
export function getStored(key, fallback = '') {
  try {
    return globalThis.localStorage?.getItem(key) || fallback
  } catch {
    return fallback
  }
}
export function setStored(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value)
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
export const when = (value) =>
  new Date(value).toLocaleString(getStored('ccLang', 'en-GB'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export const sessionDay = (value) =>
  new Date(value).toLocaleDateString(getStored('ccLang', 'en-GB'), {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export function localInput(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return ''
  const d = new Date(value)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export const returnPath = (path) =>
  /^\/(dashboard(\/[\w-]+)*|programs\/[\w-]+)$/.test(path) ? path : '/dashboard'
export function safeExternalUrl(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 1000) return null
  try {
    const parsed = new URL(trimmed)
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : null
  } catch {
    return null
  }
}
export function passwordProblem(password, confirm) {
  if (password !== confirm) return 'Passwords do not match.'
  if (new TextEncoder().encode(password).length > 72) return 'Use at most 72 UTF-8 bytes for your password.'
  if ([...password].length < 8 || !/[a-z]/i.test(password) || !/[0-9]/.test(password))
    return 'Use at least 8 characters with a letter and number.'
}
