import { useState } from 'react'
import { Link } from 'react-router-dom'
import api, { messageOf } from './services/api'
import { useData } from './services/useData'
import { Data, GlassModal } from './components/Glass'
const steps = ['Interested', 'Applied', 'Interview', 'Offer', 'Closed']
const url = '/campus/entries/'
function sections(data) {
  return Object.entries(data)
    .filter(([, rows]) => rows.length)
    .map(([kind, rows]) => (
      <section key={kind}>
        <h3>{kind}</h3>
        {rows.map((r) => (
          <div key={r.id}>
            <strong>{r.title}</strong>
            <p style={{ whiteSpace: 'pre-wrap' }}>{r.body}</p>
          </div>
        ))}
      </section>
    ))
}
export function Career({ user }) {
  const query = useData('/campus/career')
  const [preview, P] = useState(false),
    [template, T] = useState('Classic'),
    [error, E] = useState(''),
    [busy, B] = useState(false)
  async function track(title, body, id) {
    E('')
    B(true)
    try {
      if (id) await api.put(url + id, { title, body })
      else await api.post(url + 'Applications', { title, body })
      query.reload()
    } catch (e) {
      E(messageOf(e))
    } finally {
      B(false)
    }
  }
  return (
    <Data query={query}>
      {({ career }) => (
        <>
          <h2>My portfolio</h2>
          <div className="actions">
            {['Resume', 'Skills', 'Projects', 'Applications'].map((k) => (
              <Link className="btn" key={k} to={'/dashboard/hub?board=' + k}>
                Manage {k.toLowerCase()}
              </Link>
            ))}
          </div>
          <article className="panel stack">
            <h3>{user.full_name}</h3>
            <p>{user.department?.name}</p>
            <div className="actions">
              <select
                aria-label="Resume template"
                onChange={(e) => T(e.target.value)}
              >
                <option>Classic</option>
                <option>Editorial</option>
              </select>
              <button className="btn primary" onClick={() => P(true)}>
                Preview résumé
              </button>
            </div>
          </article>
          {preview && (
            <GlassModal title="Résumé preview" onClose={() => P(false)}>
              <div className={'award resume ' + template}>
                <h2>{user.full_name}</h2>
                <p>
                  {user.email} · {user.department?.name}
                </p>
                {sections({
                  Profile: career.Resume,
                  Skills: career.Skills,
                  Projects: career.Projects,
                  Certificates: career.Certificates,
                })}
              </div>
              <button className="btn" onClick={() => window.print()}>
                Print / Save PDF
              </button>
            </GlassModal>
          )}
          {error && <p role="alert">{error}</p>}
          <h2>Applications</h2>
          <p>
            Private tracker. Recording interest does not submit an application.
          </p>
          {!career.Applications.length && <p>No applications tracked yet.</p>}
          {career.Applications.map((i) => {
            const parts = i.body.split('\n'),
              stage = steps.includes(parts[0]) ? parts.shift() : steps[0]
            return (
              <article key={i.id} className="panel stack">
                <strong>{i.title}</strong>
                <p>{parts.join('\n')}</p>
                <select
                  aria-label={'Status for ' + i.title}
                  value={stage}
                  disabled={busy}
                  onChange={(e) =>
                    track(i.title, [e.target.value, ...parts].join('\n'), i.id)
                  }
                >
                  {steps.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </article>
            )
          })}
          <h2>Campus opportunities</h2>
          {!career.Opportunities.length && <p>No staff listings yet.</p>}
          {career.Opportunities.map((i) => (
            <article key={i.id} className="panel stack">
              <h3>{i.title}</h3>
              <p>{i.body}</p>
              <button
                className="btn"
                disabled={
                  busy || career.Applications.some((x) => x.title === i.title)
                }
                onClick={() =>
                  track(i.title, 'Interested\n' + i.body.slice(0, 4900))
                }
              >
                Track opportunity
              </button>
            </article>
          ))}
        </>
      )}
    </Data>
  )
}
export function MapView({ items }) {
  const [current, S] = useState('')
  const points = items
    .map((i) => {
      const parts = i.body.split(',').map((s) => s.trim())
      const lat = parts.length === 2 && parts[0] !== '' ? Number(parts[0]) : NaN
      const lng = parts.length === 2 && parts[1] !== '' ? Number(parts[1]) : NaN
      return { ...i, lat, lng }
    })
    .filter(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        p.lat >= -90 &&
        p.lat <= 90 &&
        p.lng >= -180 &&
        p.lng <= 180,
    )
  if (!points.length) return null
  const xs = points.map((p) => p.lng),
    ys = points.map((p) => p.lat)
  const factor = Math.max(Math.cos((ys[0] * Math.PI) / 180), 0.01)
  const range = (a) => Math.max(...a) - Math.min(...a)
  const scale = Math.max(range(xs) * factor, range(ys), 0.00001)
  const pos = (n, a, m) =>
    50 + (80 * m * (n - (Math.max(...a) + Math.min(...a)) / 2)) / scale + '%'
  const active = points.find((p) => p.id === current) || points[0]
  return (
    <section className="panel stack">
      <h2>Facility map</h2>
      <small>North up · Relative coordinates from campus administrators</small>
      <div className="facilities">
        {points.map((p, index) => (
          <button
            className="btn"
            aria-pressed={p === active}
            title={p.title}
            aria-label={p.title}
            key={p.id}
            style={{ left: pos(p.lng, xs, factor), top: pos(p.lat, ys, -1) }}
            onClick={() => S(p.id)}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <select
        aria-label="Facility"
        value={active.id}
        onChange={(e) => S(e.target.value)}
      >
        {points.map((p, i) => (
          <option key={p.id} value={p.id}>
            {i + 1}. {p.title}
          </option>
        ))}
      </select>
      <a
        className="btn"
        target="_blank"
        rel="noopener noreferrer"
        href={
          'https://www.google.com/maps/dir/?api=1&destination=' +
          encodeURIComponent(active.body)
        }
      >
        Directions to {active.title}
      </a>
    </section>
  )
}
