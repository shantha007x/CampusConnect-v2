import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { GlassModal, Data } from './components/Glass'
import { useData } from './services/useData'
import { getStored, setStored } from './services/programs'
import { useAuth } from './context/AuthContext'
function Results({ q, close }) {
  const { user } = useAuth()
  const data = useData(user && '/programs', user && '/departments', user && '/campus/search')
  const paths = [
    '/',
    '/explore',
    '/help',
    '/departments',
    ...(user
      ? [
          '/dashboard',
          '/dashboard/profile',
          '/dashboard/notifications',
          '/dashboard/calendar',
          '/dashboard/attendance',
          '/dashboard/certificates',
          '/dashboard/assistant',
          '/dashboard/hub',
          '/dashboard/career',
          ...(user.role === 'student'
            ? ['/dashboard/identity']
            : ['/dashboard/programs/new']),
        ]
      : ['/login', '/register']),
  ]
  const pageMatches = paths
    .map((p) => [p, p === '/' ? 'Home' : p.split('/').slice(1).join(' / ')])
    .filter(([, v]) => v.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="stack">
      {pageMatches.slice(0, 12).map(([p, v], i) => (
        <Link className="btn" key={p + i} to={p} onClick={close}>
          {v}
        </Link>
      ))}
      {user && (
        <Data query={data}>
          {(d) => (
            <>
              {[
                ...(d.programs || []).map((p) => ['/programs/' + p.id, p.title]),
                ...(d.departments || []).map((x) => ['/departments/' + x.id, x.name]),
                ...(d.hits || []).map((h) => [h.path, h.label]),
              ]
                .filter(([, v]) => v.toLowerCase().includes(q.toLowerCase()))
                .slice(0, Math.max(0, 12 - pageMatches.length))
                .map(([p, v], i) => (
                  <Link className="btn" key={p + i} to={p} onClick={close}>
                    {v}
                  </Link>
                ))}
            </>
          )}
        </Data>
      )}
    </div>
  )
}
export default function Tools() {
  const [open, O] = useState(false),
    [q, Q] = useState('')
  const [prefs, P] = useState(() =>
    Object.fromEntries(
      ['theme', 'motion', 'solid', 'accent'].map((k) => [
        k,
        getStored('cc-' + k, ''),
      ]),
    ),
  )
  useEffect(() => {
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === 'k') {
        e.preventDefault()
        O(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)')
    function apply() {
      for (const [k, v] of Object.entries(prefs)) {
        document.documentElement.dataset[k] = v
        setStored('cc-' + k, v)
      }
      if (prefs.theme === 'System')
        document.documentElement.dataset.theme = media.matches
          ? 'Light'
          : 'Dark'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [prefs])
  function close() {
    O(false)
    Q('')
  }
  return (
    <>
      {open && (
        <GlassModal title="Search and preferences" onClose={close}>
          <div className="studio stack">
            <input
              aria-label="Search"
              type="search"
              placeholder="Programs, departments, pages…"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <div className="actions">
              {Object.entries({
                theme: ['Dark', 'Light', 'System'],
                accent: ['Indigo', 'Blue', 'Violet'],
                motion: ['Motion', 'Reduced'],
                solid: ['Glass', 'Opaque'],
              }).map(([k, v]) => (
                <label key={k}>
                  {k}
                  <select
                    value={prefs[k] || v[0]}
                    onChange={(e) => P({ ...prefs, [k]: e.target.value })}
                  >
                    {v.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Campus headings and dates
                <select
                  defaultValue={getStored('ccLang', 'en-IN')}
                  onChange={(e) => {
                    setStored('ccLang', e.target.value)
                    location.reload()
                  }}
                >
                  <option value="en-IN">English</option>
                  <option value="ta-IN">தமிழ்</option>
                </select>
              </label>
            </div>
            <Results q={q} close={close} />
          </div>
        </GlassModal>
      )}
    </>
  )
}
