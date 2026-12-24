import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Send, Trash2, CalendarDays, Clock, FileText, Users, ArrowRight } from 'lucide-react'
import { Heading, Stats, Data, GlassModal, ErrorState, EmptyState, Badge, useToast } from './Glass'
import { useAuth } from '@/context/AuthContext'
import { useData } from '@/services/useData'
import { published, editable, when } from '@/services/programs'
import api, { messageOf } from '@/services/api'

export function ProgramManagement({ overview = false }) {
  const { user } = useAuth()
  const query = useData('/programs/my')
  const [filter, setFilter] = useState('All')
  const [action, setAction] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const close = () => {
    setAction(null)
    setError('')
  }
  const execute = async () => {
    setBusy(true)
    setError('')
    try {
      const path = '/programs/' + action.program.id
      if (action.remove) await api.delete(path)
      else await api.post(path + '/submit')
      toast(action.remove ? 'Program deleted.' : 'Submitted for review.')
      close()
      query.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Heading
        title={overview ? (user.role === 'faculty' ? 'Faculty' : 'Organiser') + ' dashboard' : 'My programs'}
        detail={[user.full_name, user.department?.name].filter(Boolean).join(' · ')}
      >
        <Link className="btn primary" to="/dashboard/programs/new">
          <Plus />
          Create program
        </Link>
      </Heading>
      <Data query={query}>
        {({ programs }) => {
          const groups = {
            All: programs,
            Draft: programs.filter((p) => p.status === 'Draft'),
            Submitted: programs.filter((p) => p.status === 'Submitted'),
            Rejected: programs.filter((p) => p.status === 'Rejected'),
            Published: programs.filter((p) => published.includes(p.status)),
          }
          return (
            <div className="stack">
              {overview && (
                <Stats
                  items={[
                    ['Published', groups.Published.length, CalendarDays],
                    ['Pending approval', groups.Submitted.length, Clock],
                    ['Drafts & rejected', groups.Draft.length + groups.Rejected.length, FileText],
                    ['Registered students', programs.reduce((n, p) => n + p.registered_count, 0), Users],
                  ]}
                />
              )}
              {overview && (
                <div className="spread mt-5">
                  <h2>My programs ({programs.length})</h2>
                  <Link to="/dashboard/programs" className="link">
                    Manage programs
                    <ArrowRight />
                  </Link>
                </div>
              )}
              <div className="actions">
                {Object.keys(groups).map((name) => (
                  <button
                    className="btn tab"
                    key={name}
                    aria-pressed={name === filter}
                    onClick={() => setFilter(name)}
                  >
                    {name} ({groups[name].length})
                  </button>
                ))}
              </div>
              <div key={filter} className="stack enter">
                {groups[filter].length ? (
                  groups[filter].map((p) => (
                    <article key={p.id} className="panel stack">
                      <div className="spread">
                        <h3>
                          <Link to={'/programs/' + p.id}>{p.title}</Link>
                        </h3>
                        <Badge status={p.status} />
                      </div>
                      <div className="meta">
                        <span>
                          <CalendarDays />
                          {when(p.start_date)}
                        </span>
                        <span>{p.category_name}</span>
                        <span>{p.format}</span>
                        <span>
                          <Users />
                          {p.registered_count} / {p.capacity} registered
                        </span>
                        <span>{p.sessions_count} sessions</span>
                      </div>
                      {p.review_note && <p className="sub">Review note · {p.review_note}</p>}
                      <div className="actions">
                        <Link to={'/programs/' + p.id} className="btn">
                          View details
                        </Link>
                        {editable(p, user) && (
                          <>
                            <Link className="btn" to={'/dashboard/programs/' + p.id + '/edit'}>
                              <Pencil />
                              Edit
                            </Link>
                            <button className="btn primary" onClick={() => setAction({ program: p })}>
                              <Send />
                              Submit for review
                            </button>
                          </>
                        )}
                        {(user.role === 'admin' || editable(p, user)) && (
                            <button
                              aria-label={'Delete ' + p.title}
                              className="btn danger"
                              onClick={() => setAction({ program: p, remove: true })}
                            >
                              <Trash2 />
                              Delete
                            </button>
                        )}
                      </div>
                    </article>
                  ))
                ) : (
                  <EmptyState title={programs.length ? 'No programs in this view' : 'No programs yet'}>
                    {!programs.length && (
                      <Link className="link" to="/dashboard/programs/new">
                        Create your first draft
                      </Link>
                    )}
                  </EmptyState>
                )}
              </div>
            </div>
          )
        }}
      </Data>
      {action && (
        <GlassModal
          title={action.remove ? 'Delete program?' : 'Submit for review?'}
          busy={busy}
          onClose={close}
        >
          <div className="stack">
            <strong>{action.program.title}</strong>
            <p>
              {action.remove
                ? user.role === 'admin'
                  ? 'This removes the program and its sessions from campus listings, calendars and dashboards. Registration and waitlist records are retained.'
                  : 'This permanently deletes the program and its sessions.'
                : 'Editing is locked while an admin reviews the program.'}
            </p>
            {action.remove && user.role === 'admin' && (
              <p>Registered: {action.program.registered_count} · Waitlisted: {Math.max(0, (action.program.enrollment_count ?? action.program.registered_count) - action.program.registered_count)}</p>
            )}
            {error && <ErrorState error={error} />}
            <div className="actions">
              <button className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button
                className={'btn ' + (action.remove ? 'danger' : 'primary')}
                disabled={busy}
                onClick={execute}
              >
                {action.remove ? 'Delete program' : 'Submit'}
              </button>
            </div>
          </div>
        </GlassModal>
      )}
    </>
  )
}
