import { Access, CatalogSetup } from '../../components/Access'
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  BookOpen,
  CalendarDays,
  Clock,
  Check,
  X,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  Heading,
  Data,
  Stats,
  EmptyState,
  GlassModal,
  ErrorState,
  useToast,
} from '@/components/Glass'
import api, { messageOf } from '@/services/api'
import { useAuth } from '@/context/AuthContext'
import { useData } from '@/services/useData'
import { when } from '@/services/programs'
export function AdminDashboard() {
  const { user: currentUser } = useAuth()
  const query = useData('/admin/overview')
  const users = useData('/admin/users')
  const [requests, setRequests] = useState([])
  const [requestError, setRequestError] = useState('')
  const [revision, refreshRequests] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      if (document.hidden) return
      try {
        const {data} = await api.get('/admin/requests', {signal:controller.signal})
        if (!controller.signal.aborted) {
          setRequests(data.requests)
          setRequestError('')
        }
      } catch (err) {
        if (!controller.signal.aborted) setRequestError(messageOf(err))
      }
    }
    load()
    const timer = setInterval(load, 15000)
    document.addEventListener('visibilitychange',load)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange',load)
    }
  },[revision])
  const [account, manage] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [review, setReview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const close = () => {
    setReview(null)
    setError('')
  }
  const closeDelete = () => {
    setDeleteTarget(null)
    setDeleteError('')
  }
  async function confirmDeleteUser() {
    if (!deleteTarget || deleteBusy) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete('/admin/users/' + encodeURIComponent(deleteTarget.id))
      toast('User deleted.')
      closeDelete()
      refreshRequests((n) => n + 1)
      users.reload()
      query.reload()
    } catch (err) {
      setDeleteError(messageOf(err))
    } finally {
      setDeleteBusy(false)
    }
  }
  async function decide(e) {
    e.preventDefault()
    const note = new FormData(e.currentTarget).get('note').trim()
    setBusy(true)
    try {
      const { data } = await api.post('/programs/' + review.p.id + '/review', {
        decision: review.decision,
        note,
      })
      toast('Review saved. ' + data.program.status + '.')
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
        title="Admin dashboard"
        detail="Institution overview and program approvals"
      >
        <div className="actions">
          <Link className="btn" to="/dashboard/programs">Manage programs</Link>
          <Link className="btn primary" to="/dashboard/programs/new">
          <Plus />
          Create program
        </Link>
        </div>
      </Heading>
      <section className="glass panel stack" aria-live="polite">
        <h2>Access requests ({requests.length})</h2>
        {requestError && <p role="alert">{requestError}</p>}
        {requests.map(r => <div className="spread" key={r.id}>
          <div style={{overflowWrap:'anywhere'}}>
            <strong>{r.full_name} · {r.role === 'faculty' ? 'Staff' : 'Organiser'}</strong>
            <p>{r.email}</p>
          </div>
          <button className="btn primary" onClick={()=>manage(r)}>Review request</button>
        </div>)}
      </section>
      <CatalogSetup onSaved={query.reload} />
      <Data query={query}>
        {({ stats: s, pending_programs: list }) => (
          <div className="stack">
            <Stats
              items={[
                ['Total users', s.users, Users],
                ['Total programs', s.total_programs, BookOpen],
                ['Published', s.live_programs, CalendarDays],
                ['Pending approval', s.pending_programs, Clock],
              ]}
            />
            <div className="panel admin-breakdown">
              {[
                ['Students', s.students],
                ['Faculty', s.faculty],
                ['Organisers', s.organisers],
                ['Admins', s.admins],
                ['Departments', s.departments],
                ['Active registrations', s.registrations],
              ].map(([label, count]) => (
                <div key={label}>
                  <small>{label}</small>
                  <h3>{count}</h3>
                </div>
              ))}
            </div>
            <h2 className="mt-6">Programs awaiting approval</h2>
            {list.length ? (
              list.map((p) => (
                <article key={p.id} className="glass panel stack">
                  <div>
                    <div className="eyebrow mb-3">{p.category_name}</div>
                    <h3>{p.title}</h3>
                    <p className="sub mt-1">
                      {p.creator_name} · {p.department_name}
                    </p>
                  </div>
                  <p>{p.description}</p>
                  <div className="meta">
                    {[
                      when(p.start_date),
                      p.format,
                      p.venue,
                      p.capacity + ' seats',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  <div className="actions">
                    <Link to={'/programs/' + p.id} className="btn">
                      View details
                    </Link>
                    <button
                      className="btn primary"
                      onClick={() => setReview({ p, decision: 'approve' })}
                    >
                      <Check />
                      Approve
                    </button>
                    <button
                      className="btn danger"
                      onClick={() => setReview({ p, decision: 'reject' })}
                    >
                      <X />
                      Reject
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <EmptyState title="No submissions awaiting review" />
            )}
          </div>
        )}
      </Data>
      <h2 className="mt-10 mb-5">User directory</h2>
      <Data query={users}>
        {({ users }) => {
          const groups = {
            all: ['All', users],
            student: ['Students', users.filter((u) => u.role === 'student')],
            faculty: ['Staff', users.filter((u) => u.role === 'faculty')],
            organiser: ['Organisers', users.filter((u) => u.role === 'organiser')],
            admin: ['Admins', users.filter((u) => u.role === 'admin')],
          }
          const [activeLabel, visibleUsers] = groups[roleFilter] || groups.all
          return (
            <div className="stack">
              <div className="actions" role="group" aria-label="Filter users by role">
                {Object.entries(groups).map(([key, [label, rows]]) => (
                  <button
                    key={key}
                    type="button"
                    className="btn tab"
                    aria-pressed={roleFilter === key}
                    onClick={() => setRoleFilter(key)}
                  >
                    {label} ({rows.length})
                  </button>
                ))}
              </div>
              {visibleUsers.length ? (
                <div className="panel directory">
                  <table aria-label="Users">
                    <thead>
                      <tr>
                        {['Name', 'Email', 'Department', 'Role', 'Access'].map(
                          (h) => (
                            <th key={h} scope="col">
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUsers.map((u) => (
                        <tr key={u.id}>
                          <td>{u.full_name}</td>
                          <td><span style={{ overflowWrap: 'anywhere' }}>{u.email || 'Email not registered'}</span></td>
                          <td>
                            {u.department
                              ? u.department.code + ' · ' + u.department.name
                              : 'Unassigned'}
                            {u.role === 'student' && u.academic_year ? ` · Year ${u.academic_year}` : ''}
                          </td>
                          <td>
                            <span className="badge capitalize">
                              {u.role === 'faculty' ? 'Staff' : u.role}
                            </span>
                            {!u.is_active && (
                              <span className={'badge ml-2 ' + (u.suspended ? 'bad' : 'wait')}>
                                {u.suspended ? 'Suspended' : 'Pending'}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="actions" style={{ gap: '8px' }}>
                              <button className="btn" onClick={() => manage(u)}>
                                {u.is_active ? 'Manage' : u.suspended ? 'Restore' : 'Review request'}
                              </button>
                              {currentUser?.id !== u.id && (
                                <button
                                  type="button"
                                  className="btn danger"
                                  aria-label={'Delete ' + u.full_name}
                                  onClick={() => {
                                    setDeleteError('')
                                    setDeleteTarget(u)
                                  }}
                                >
                                  <Trash2 />
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState title={`No ${activeLabel.toLowerCase()} found`} />
              )}
            </div>
          )
        }}
      </Data>
      {account && (
        <Access
          user={account}
          refresh={() => {
            refreshRequests(n=>n+1)
            users.reload()
            query.reload()
          }}
          close={() => manage(null)}
        />
      )}
      {deleteTarget && (
        <GlassModal title="Delete user?" onClose={closeDelete} busy={deleteBusy}>
          <div className="stack">
            <p>
              <strong>{deleteTarget.full_name}</strong> ({deleteTarget.email || 'Email not registered'})
            </p>
            <p className="sub">
              This permanently removes this account, login credentials, active sessions, posts,
              direct messages, registrations, and any programs owned by this user.
            </p>
            {deleteError && <ErrorState error={deleteError} />}
            <div className="actions">
              <button
                type="button"
                className="btn"
                disabled={deleteBusy}
                onClick={closeDelete}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={deleteBusy}
                onClick={confirmDeleteUser}
              >
                {deleteBusy ? 'Deleting…' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </GlassModal>
      )}
      {review && (
        <GlassModal
          title={
            review.decision === 'approve'
              ? 'Approve program?'
              : 'Reject program?'
          }
          onClose={close}
          busy={busy}
        >
          <form className="stack" onSubmit={decide}>
            <strong>{review.p.title}</strong>
            <label>
              Review note (optional)
              <textarea
                name="note"
                maxLength={500}
                className="input"
                rows={4}
              />
            </label>
            {error && <ErrorState error={error} />}
            <div className="actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={close}
              >
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                Confirm{' '}
                {review.decision === 'approve' ? 'approval' : 'rejection'}
              </button>
            </div>
          </form>
        </GlassModal>
      )}
    </>
  )
}
