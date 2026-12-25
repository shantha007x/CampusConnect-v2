import { useState } from 'react'
import { Data, GlassModal } from './Glass'
import { useData } from '../services/useData'
import { useAuth } from '../context/AuthContext'
import api, { messageOf } from '../services/api'
export function Access({ user, close, refresh }) {
  const { user: current } = useAuth()
  const query = useData('/departments')
  const isSelf = current?.id === user.id
  const approving = !user.is_active && !user.suspended && ['faculty','organiser'].includes(user.role)
  const [error, E] = useState(''),
    [busy, B] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false)
  async function send(path, body) {
    if (busy) return
    B(true)
    E('')
    try {
      await api.post('/admin/' + path, body)
      refresh()
      close()
    } catch (e) {
      E(messageOf(e))
    } finally {
      B(false)
    }
  }
  async function removeUser() {
    if (busy) return
    B(true)
    E('')
    try {
      await api.delete('/admin/users/' + encodeURIComponent(user.id))
      refresh()
      close()
    } catch (e) {
      E(messageOf(e))
    } finally {
      B(false)
    }
  }
  return (
    <GlassModal title={user.full_name} onClose={close} busy={busy}>
      <div className="stack">
        <p>
          <span style={{ overflowWrap: 'anywhere' }}>{user.email || 'Email not registered'}</span> · {user.role}
        </p>
        <p>{[user.college,user.department_name].filter(Boolean).join(' · ')}</p>
        <Data query={query}>
          {({ departments }) =>
            departments.length > 0 && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  send(approving ? 'membership/' + user.id : 'assign', {
                    approve: true,
                    id: user.id,
                    department_id: e.target.department.value,
                  })
                }}
              >
                <label>
                  Department
                  <select
                    className="input"
                    name="department"
                    defaultValue={user.department_id || ''}
                    required
                  >
                    <option value="">Select a department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn" disabled={busy}>
                  {approving ? 'Approve & assign department' : 'Assign department'}
                </button>
              </form>
            )
          }
        </Data>
        {!isSelf && (approving ? (
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => send('membership/' + user.id, { approve: false })}
          >
            Reject request
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              send('membership/' + user.id, { approve: !user.is_active })
            }
          >
            {user.is_active ? 'Suspend access' : 'Approve role'}
          </button>
        ))}
        {!isSelf && (confirmDelete ? (
          <div className="stack">
            <small>
              Permanently delete this user, credentials, sessions, posts, and owned programs?
            </small>
            <div className="actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={removeUser}
              >
                {busy ? 'Deleting…' : 'Confirm delete'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete user
          </button>
        ))}
        {error && <p role="alert">{error}</p>}
      </div>
    </GlassModal>
  )
}
export function CatalogSetup({ onSaved }) {
  const [msg, M] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <details className="panel">
      <summary>Manage departments and categories</summary>
      <form
        className="stack mt-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const form = e.target
          setBusy(true)
          M('')
          try {
            await api.post(
              '/admin/catalog',
              Object.fromEntries(new FormData(form)),
            )
            M('Saved.')
            form.reset()
            onSaved?.()
          } catch (err) {
            M(messageOf(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <select className="input" name="kind" aria-label="Type" disabled={busy}>
          <option value="departments">Department</option>
          <option value="categories">Category</option>
        </select>
        <input
          className="input"
          name="name"
          required
          aria-label="Name"
          placeholder="Name"
          disabled={busy}
        />
        <input
          name="code"
          className="input"
          aria-label="Code"
          required
          placeholder="Code"
          disabled={busy}
        />
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <p role="status">{msg}</p>
      </form>
    </details>
  )
}
