import { Link, useParams, useLocation } from 'react-router-dom'
import { useState } from 'react'
import { ArrowLeft, CalendarDays, MapPin, Clock, UserRound, Mail, ExternalLink } from 'lucide-react'
import { Data, GlassModal, Badge, ErrorState, useToast } from '@/components/Glass'
import { Art } from '@/components/Catalog'
import { useAuth } from '@/context/AuthContext'
import { useData } from '@/services/useData'
import { available, when, seats, sessionDay, editable, safeExternalUrl } from '@/services/programs'
import api, { messageOf } from '@/services/api'
export function ProgramDetails() {
  const rawId = useParams().id
  const id = encodeURIComponent(rawId)
  const { user } = useAuth()
  const student = user?.role === 'student'
  const query = useData('/programs/' + id, student && '/registrations/program/' + id)
  const [busy, setBusy] = useState(false)
  const [confirm, ask] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const { pathname } = useLocation()
  async function act(reg, programLink) {
    setBusy(true)
    setError('')
    try {
      if (reg) {
        await api.delete('/registrations/' + reg.id)
        toast(reg.status === 'waitlisted' ? 'You left the waitlist.' : 'Registration cancelled.')
      } else {
        const { data } = await api.post('/registrations', { program_id: rawId })
        const target = safeExternalUrl(data.registration?.registration_link || programLink)
        const base =
          data.registration.status === 'registered'
            ? 'Registration confirmed.'
            : 'You joined the waitlist.'
        if (target) {
          toast(base + ' Redirecting…')
          window.location.assign(target)
          return
        }
        toast(base)
      }
      query.reload()
    } catch (err) {
      setError(messageOf(err))
      if (err.response?.status === 409) query.reload()
    } finally {
      ask(false)
      setBusy(false)
    }
  }
  return (
    <div className="wrap page stack">
      <Link className="link justify-self-start" to="/explore">
        <ArrowLeft />
        Explore programs
      </Link>
      <Data query={query}>
        {({ program: p, registration: reg }) => {
          const canJoin = available(p),
            left = seats(p),
            extLink = safeExternalUrl(p.registration_link)
          const cancel = reg?.status === 'waitlisted' ? 'Leave waitlist' : 'Cancel registration'
          return (
            <>
              <div className="panel stack detail-hero">
                <Art p={p} />
                <div className="actions">
                  <span className="eyebrow">{p.category_name}</span>
                  <Badge status={p.status} />
                </div>
                <h1>{p.title}</h1>
                <Link className="link justify-self-start" to={'/departments/' + p.department_id}>
                  {p.department_name}
                </Link>
              </div>
              <div className="split">
                <div className="stack">
                  <article className="panel stack">
                    {[
                      ['About the program', p.description],
                      ['Learning objectives', p.learning_objectives],
                      ['Prerequisites', p.prerequisites],
                      ['Eligibility', p.eligibility],
                      ['Review note', p.review_note],
                    ].map(
                      ([heading, value]) =>
                        value && (
                          <div key={heading}>
                            <h3 className="mb-2">{heading}</h3>
                            <p className="whitespace-pre-line">{value}</p>
                          </div>
                        ),
                    )}
                  </article>
                  <section className="panel stack">
                    <h2>Sessions</h2>
                    {p.sessions.length > 0 && <small>Session times are local to the venue.</small>}
                    {!p.sessions.length && <p>No session schedule has been posted.</p>}
                    <ol>
                      {p.sessions.map((s) => (
                        <li className="timeline" key={s.id}>
                          <h3>{s.title}</h3>
                          <p>
                            {sessionDay(s.session_date)} · {s.start_time} – {s.end_time}
                          </p>
                          <small>{[s.venue, s.trainer_name].filter(Boolean).join(' · ')}</small>
                        </li>
                      ))}
                    </ol>
                  </section>
                </div>
                <aside className="glass panel stack order-first lg:order-none">
                  <h2 className="text-xl">Program details</h2>
                  {[
                    [CalendarDays, when(p.start_date), 'Starts'],
                    [CalendarDays, p.end_date && when(p.end_date), 'Ends'],
                    [MapPin, [p.format, p.venue].filter(Boolean).join(' · '), 'Format and venue'],
                    [UserRound, p.trainer_name, 'Trainer'],
                    [Mail, p.contact_details, 'Contact'],
                    [
                      Clock,
                      p.registration_deadline && when(p.registration_deadline),
                      'Registration deadline',
                    ],
                  ].map(
                    ([Icon, value, label]) =>
                      value && (
                        <div className="row" key={label}>
                          <span className="tile-icon">
                            <Icon />
                          </span>
                          <div>
                            <small>{label}</small>
                            <div>{value}</div>
                          </div>
                        </div>
                      ),
                  )}
                  {extLink && (
                    <div className="row">
                      <span className="tile-icon">
                        <ExternalLink />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <small>Registration link</small>
                        <div style={{ overflowWrap: 'anywhere' }}>
                          <a className="link" href={extLink} target="_blank" rel="noopener noreferrer">
                            {new URL(extLink).hostname}
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="spread mb-2">
                      <strong>
                        {p.registered_count} / {p.capacity} registered
                      </strong>
                      {canJoin && <small>{left} seats left</small>}
                    </div>
                    <progress aria-label="Capacity filled" value={p.registered_count} max={p.capacity} />
                  </div>
                  {(reg?.status === 'waitlisted' || (!left && canJoin && !reg)) && (
                    <p className="sub">
                      Students move off the waitlist in order as seats open. Check your dashboard for your
                      status.
                    </p>
                  )}
                  {error && <ErrorState error={error} />}
                  {reg ? (
                    <>
                      <Badge status={reg.status} />
                      {extLink && (
                        <a className="btn primary" href={extLink} target="_blank" rel="noopener noreferrer">
                          <ExternalLink />
                          Open registration link
                        </a>
                      )}
                      {Date.parse(p.start_date) > Date.now() ? (
                        <button className="btn danger" disabled={busy} onClick={() => ask(true)}>
                          {cancel}
                        </button>
                      ) : (
                        <p>Cancellation closed when this program started.</p>
                      )}
                    </>
                  ) : canJoin ? (
                    !user ? (
                      <Link className="btn primary" to="/login" state={{ from: pathname }}>
                        Log in to register
                      </Link>
                    ) : student ? (
                      <button className="btn primary" onClick={() => act(null, extLink)} disabled={busy}>
                        {busy ? 'Saving…' : left ? 'Register now' : 'Join waitlist'}
                      </button>
                    ) : (
                      <p>Registration is for students.</p>
                    )
                  ) : (
                    <p>Registration is unavailable.</p>
                  )}
                  {user && editable(p, user) && (
                    <Link className="btn" to={'/dashboard/programs/' + id + '/edit'}>
                      Edit program
                    </Link>
                  )}
                  {confirm && reg && (
                    <GlassModal title={cancel + '?'} busy={busy} onClose={() => ask(false)}>
                      <p>You will give up your place in {p.title}.</p>
                      <div className="actions mt-5">
                        <button className="btn" disabled={busy} onClick={() => ask(false)}>
                          Keep my place
                        </button>
                        <button className="btn danger" disabled={busy} onClick={() => act(reg)}>
                          Confirm
                        </button>
                      </div>
                    </GlassModal>
                  )}
                </aside>
              </div>
            </>
          )
        }}
      </Data>
    </div>
  )
}
