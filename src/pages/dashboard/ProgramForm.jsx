import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import api, { messageOf } from '@/services/api'
import { ArrowLeft, Plus, Trash2, AlertCircle, Save, Send, Calendar } from 'lucide-react'

import { localInput, editable, formats as FORMATS, safeExternalUrl } from '@/services/programs'
import { Data, EmptyState, useToast } from '@/components/Glass'
import { useData } from '@/services/useData'

const emptySession = () => ({
  title: '',
  session_date: '',
  start_time: '10:00',
  end_time: '12:00',
  venue: '',
  trainer_name: '',
})

const emptyForm = {
  title: '',
  description: '',
  faculty_count: '',
  category_id: '',
  department_id: '',
  format: 'On campus',
  venue: '',
  start_date: '',
  end_date: '',
  registration_deadline: '',
  registration_link: '',
  capacity: '30',
  learning_objectives: '',
  prerequisites: '',
  eligibility: '',
  trainer_name: '',
  contact_details: '',
}

export function ProgramForm() {
  const { id } = useParams()
  const { user } = useAuth()
  const query = useData('/departments', '/categories', id && '/programs/' + encodeURIComponent(id))
  if (user.role !== 'admin' && !user.department_id)
    return (
      <EmptyState title="Choose a department first">
        <Link to="/dashboard/profile" className="btn">
          Edit profile
        </Link>
      </EmptyState>
    )
  return (
    <Data query={query}>
      {(data) =>
        data.program && !editable(data.program, user) ? (
          <EmptyState title="Editing is unavailable">
            <p>
              Only drafts or rejected programs in your department can be edited by their owner. Admins can
              edit eligible drafts across departments.
            </p>
            <Link to="/dashboard/programs" className="btn">
              My programs
            </Link>
          </EmptyState>
        ) : (
          <Editor {...data} user={user} />
        )
      }
    </Data>
  )
}

function CatalogField({ kind, label, field, items, value, update, user }) {
  const admin = user.role === 'admin'
  const department = kind === 'departments'
  const [added, setAdded] = useState([])
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const baseOptions = [...items, ...added.filter((a) => !items.some((i) => i.id === a.id))]
  const options = department
    ? [
        { id: 'all-departments', code: 'ALL', name: 'All Departments' },
        ...baseOptions.filter((i) => (admin ? true : i.id === user.department_id)),
      ]
    : baseOptions
  const suggestions = (
    department
      ? []
      : [
          'Workshop',
          'Seminar',
          'Hackathon',
          'Conference',
          'Training',
          'Cultural',
          'Sports',
          'Career Development',
        ]
  ).filter((name) => name?.trim() && !options.some((i) => i.name.toLowerCase() === name.trim().toLowerCase()))
  function select(key) {
    setError('')
    if (key.startsWith('new:')) {
      const name = suggestions[Number(key.slice(4))] || ''
      setDraft({
        name,
        code: name
          .replace(/[^a-z0-9]/gi, '')
          .slice(0, 10)
          .toUpperCase(),
      })
    } else {
      setDraft(null)
      update(field, key)
    }
  }
  async function save() {
    if (busy) return
    if (!draft.name.trim() || !draft.code.trim()) return setError('Enter a name and code.')
    setBusy(true)
    setError('')
    try {
      const {
        data: { item },
      } = await api.post('/admin/catalog', { kind, ...draft })
      if (!options.some((o) => o.id === item.id)) setAdded((prev) => [...prev, item])
      update(field, item.id)
      setDraft(null)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <label htmlFor={field} className="label">
        {label}
      </label>
      <select
        id={field}
        className="input"
        required
        disabled={busy}
        value={draft ? '' : value}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">
          {draft && !department ? 'Save the ' + label.toLowerCase() + ' below' : 'Select a ' + label.toLowerCase()}
        </option>
        {options.map((i) => (
          <option key={i.id} value={i.id}>
            {department && i.code ? i.code + ' — ' : ''}
            {i.name}
          </option>
        ))}
        {admin && suggestions.length > 0 && (
          <optgroup label="Suggested categories">
            {suggestions.map((name, i) => (
              <option key={name} value={'new:' + i}>
                + {name}
              </option>
            ))}
          </optgroup>
        )}
        {admin && !department && <option value="new:custom">+ Add a new {label.toLowerCase()}</option>}
      </select>
      {admin && !draft && (
        <button type="button" className="link mt-2" onClick={() => select('new:custom')}>
          + Add {label.toLowerCase()}
        </button>
      )}
      {draft && (
        <fieldset
          className="stack mt-2"
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
              e.preventDefault()
              save()
            }
          }}
        >
          <legend>Add to campus {kind}</legend>
          {['name', 'code'].map((key) => (
            <label key={key}>
              {label} {key}
              <input
                className="input"
                maxLength={key === 'name' ? 100 : 18}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          <button type="button" className="btn primary" onClick={save}>
            {busy ? 'Saving…' : 'Save & select'}
          </button>
          <button type="button" className="btn" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </fieldset>
      )}
      {!admin && department && <p>Choose your department or All Departments for campus-wide programs.</p>}
      {!admin && !options.length && <p role="status">Ask an administrator to add campus {kind} first.</p>}
    </div>
  )
}

function Editor({ program, departments, categories, user }) {
  const [id, setId] = useState(program?.id)
  const [version, setVersion] = useState(program?.updated_at)
  const isEdit = !!id
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState(() => {
    const initial = { ...emptyForm, department_id: user.department_id || '' }
    if (program) {
      for (const key in initial) initial[key] = program[key] ?? ''
      if (!initial.format) initial.format = 'On campus'
      for (const key of ['start_date', 'end_date', 'registration_deadline'])
        initial[key] = localInput(program[key])
    }
    return initial
  })
  const [sessions, setSessions] = useState(() =>
    program
      ? (program.sessions || []).map((s) => ({
          ...s,
          session_date: (s.session_date || '').slice(0, 10),
          venue: s.venue || '',
          trainer_name: s.trainer_name || '',
        }))
      : [],
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const instant = (key) =>
    !form[key]
      ? undefined
      : program && localInput(program[key]) === form[key]
        ? program[key]
        : new Date(form[key]).toISOString()
  const update = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  const updateSession = (index, field, value) => {
    setSessions((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)))
  }

  const addSession = () => setSessions((prev) => [...prev, emptySession()])
  const removeSession = (index) => setSessions((prev) => prev.filter((_, i) => i !== index))

  const buildPayload = () => ({
    expected_updated_at: version,
    title: form.title.trim(),
    description: form.description.trim(),
    faculty_count: form.faculty_count === '' ? null : Number(form.faculty_count),
    category_id: form.category_id,
    department_id: form.department_id,
    format: form.format,
    venue: form.venue.trim() || undefined,
    start_date: instant('start_date'),
    end_date: instant('end_date'),
    registration_deadline: instant('registration_deadline'),
    registration_link: form.registration_link.trim() || undefined,
    capacity: Number(form.capacity),
    learning_objectives: form.learning_objectives.trim() || undefined,
    prerequisites: form.prerequisites.trim() || undefined,
    eligibility: form.eligibility.trim() || undefined,
    trainer_name: form.trainer_name.trim() || undefined,
    contact_details: form.contact_details.trim() || undefined,
    sessions: sessions.map((s) => ({
      title: s.title.trim(),
      session_date: s.session_date,
      start_time: s.start_time,
      end_time: s.end_time,
      venue: s.venue.trim() || undefined,
      trainer_name: s.trainer_name.trim() || undefined,
    })),
  })

  const validate = () => {
    if (!form.title.trim()) return 'Please enter a program title.'
    if (form.title.trim().length < 5) return 'Title must be at least 5 characters long.'
    if (form.description.trim().length < 10) return 'Description needs at least 10 characters.'
    if (!form.category_id) return 'Please choose a category.'
    if (!form.department_id) return 'Please choose a department.'
    if (!form.start_date) return 'Please choose a start date.'
    if (form.end_date && form.end_date < form.start_date) return 'End date cannot be before the start date.'
    if (form.registration_deadline && form.registration_deadline >= form.start_date) {
      return 'Registration deadline must be before the start date.'
    }
    if (form.registration_link.trim() && !safeExternalUrl(form.registration_link)) {
      return 'Enter a valid registration link starting with https:// or http://.'
    }
    const faculty = Number(form.faculty_count)
    if (!Number.isSafeInteger(faculty) || faculty < 0) return 'Faculty count must be a whole number of 0 or more.'
    const cap = Number(form.capacity)
    if (!Number.isInteger(cap) || cap < 1 || cap > 100000)
      return 'Capacity must be a whole number from 1 to 100,000.'
    const incomplete = sessions.findIndex(
      (s) => !s.title.trim() || !s.session_date || !s.start_time || !s.end_time,
    )
    if (incomplete !== -1) return `Session ${incomplete + 1} needs a title, date and times.`
    const badTime = sessions.findIndex((s) => s.start_time && s.end_time && s.end_time <= s.start_time)
    if (badTime !== -1) return `Session ${badTime + 1} end time must be after its start time.`
    return ''
  }

  const handleSave = async (submitAfter) => {
    const validationError =
      validate() ||
      (submitAfter &&
        (Date.parse(form.start_date) <= Date.now() || Date.parse(form.registration_deadline) <= Date.now()) &&
        'Start time and registration deadline must be in the future to submit.')
    if (validationError) {
      setError(validationError)
      window.scrollTo(0, 0)
      return
    }
    setError('')
    setIsSaving(true)
    let saved = false
    try {
      const payload = buildPayload()
      const res = isEdit ? await api.put(`/programs/${id}`, payload) : await api.post('/programs', payload)
      const programId = res.data.program?.id || id
      setVersion(res.data.program.updated_at)
      setId(programId)
      saved = true
      if (submitAfter) {
        await api.post(`/programs/${programId}/submit`)
      }
      toast(submitAfter ? 'Submitted for review.' : 'Changes saved.')
      navigate('/dashboard/programs', { replace: true })
    } catch (err) {
      setError((saved ? 'Saved successfully, but review submission failed. ' : '') + messageOf(err))
      window.scrollTo(0, 0)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="max-w-4xl">
      <Link to="/dashboard/programs" className="link">
        <ArrowLeft className="w-4 h-4" />
        Back to my programs
      </Link>

      <div className="mb-6">
        <h1>{isEdit ? 'Edit program' : 'Create a program'}</h1>
        <p className="mt-2 text-muted">
          Save a draft, then submit it for admin approval. It becomes visible to students once approved.
        </p>
      </div>

      {error && (
        <div className="notice row mb-5" role="alert">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleSave(e.nativeEvent.submitter?.value === 'submit')
        }}
        className="space-y-6"
      >
        <fieldset disabled={isSaving} className="stack">
          <section className="panel glass space-y-4">
            <h2 className="text-lg font-semibold text-text">Basics</h2>

            <div>
              <label htmlFor="title" className="label">
                Program title
              </label>
              <input
                id="title"
                type="text"
                value={form.title}
                onChange={(e) => update('title', e.target.value)}
                maxLength={150}
                required
                className="input"
                placeholder="e.g. Full-Stack Web Development Bootcamp"
              />
            </div>

            <div>
              <label htmlFor="description" className="label">
                Description
              </label>
              <textarea
                id="description"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                rows={4}
                required
                className="input h-auto resize-y py-2"
                placeholder="What is this program about? Who is it for?"
              />
            </div>

            <div>
              <label htmlFor="faculty_count" className="label">
                Faculty Count
              </label>
              <input
                id="faculty_count"
                name="faculty_count"
                className="input"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="Number of faculty for this program"
                value={form.faculty_count}
                onChange={(e) => update('faculty_count', e.target.value)}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <CatalogField
                kind="categories"
                field="category_id"
                label="Category"
                items={categories}
                value={form.category_id}
                update={update}
                user={user}
              />
              <CatalogField
                kind="departments"
                field="department_id"
                label="Department"
                items={departments}
                value={form.department_id}
                update={update}
                user={user}
              />
            </div>
          </section>

          {/* Schedule & venue */}
          <section className="panel glass space-y-4">
            <h2 className="text-lg font-semibold text-text">Schedule &amp; venue</h2>
            <small>
              Program times use your device time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
              Enter session times as local venue time.
            </small>

            <div className="grid md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="start_date" className="label">
                  Start date
                </label>
                <input
                  id="start_date"
                  type="datetime-local"
                  value={form.start_date}
                  onChange={(e) => update('start_date', e.target.value)}
                  required
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="end_date" className="label">
                  End date <span className="text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="end_date"
                  type="datetime-local"
                  value={form.end_date}
                  onChange={(e) => update('end_date', e.target.value)}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="registration_deadline" className="label">
                  Registration deadline (optional)
                </label>
                <input
                  id="registration_deadline"
                  type="datetime-local"
                  value={form.registration_deadline}
                  onChange={(e) => update('registration_deadline', e.target.value)}
                  className="input"
                />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="format" className="label">
                  Format
                </label>
                <select
                  id="format"
                  value={form.format}
                  onChange={(e) => update('format', e.target.value)}
                  className="input"
                >
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="venue" className="label">
                  Venue <span className="text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="venue"
                  type="text"
                  value={form.venue}
                  onChange={(e) => update('venue', e.target.value)}
                  className="input"
                  placeholder="e.g. Seminar Hall, Block A"
                />
              </div>
              <div>
                <label htmlFor="capacity" className="label">
                  Capacity
                </label>
                <input
                  id="capacity"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="100000"
                  step="1"
                  value={form.capacity}
                  onChange={(e) => update('capacity', e.target.value)}
                  required
                  className="input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="registration_link" className="label">
                Registration link <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                id="registration_link"
                type="url"
                value={form.registration_link}
                onChange={(e) => update('registration_link', e.target.value)}
                maxLength={1000}
                className="input"
                placeholder="https://forms.gle/... or event registration URL"
              />
              <small className="text-muted mt-1 block">
                When students register for this event, they will be redirected to this link.
              </small>
            </div>
          </section>

          {/* Details */}
          <section className="panel glass space-y-4">
            <h2 className="text-lg font-semibold text-text">Details</h2>

            <div>
              <label htmlFor="learning_objectives" className="label">
                What participants will learn <span className="text-muted font-normal">(optional)</span>
              </label>
              <textarea
                id="learning_objectives"
                value={form.learning_objectives}
                onChange={(e) => update('learning_objectives', e.target.value)}
                rows={3}
                className="input h-auto resize-y py-2"
                placeholder="List the key outcomes, one per line"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prerequisites" className="label">
                  Prerequisites <span className="text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  id="prerequisites"
                  value={form.prerequisites}
                  onChange={(e) => update('prerequisites', e.target.value)}
                  rows={2}
                  className="input h-auto resize-y py-2"
                  placeholder="Prior knowledge or tools required"
                />
              </div>
              <div>
                <label htmlFor="eligibility" className="label">
                  Eligibility <span className="text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  id="eligibility"
                  value={form.eligibility}
                  onChange={(e) => update('eligibility', e.target.value)}
                  rows={2}
                  className="input h-auto resize-y py-2"
                  placeholder="e.g. Open to all students, years 2–4"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="trainer_name" className="label">
                  Lead trainer / speaker <span className="text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="trainer_name"
                  type="text"
                  value={form.trainer_name}
                  onChange={(e) => update('trainer_name', e.target.value)}
                  className="input"
                  placeholder="Name or organisation"
                />
              </div>
              <div>
                <label htmlFor="contact_details" className="label">
                  Contact details <span className="text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="contact_details"
                  type="text"
                  value={form.contact_details}
                  onChange={(e) => update('contact_details', e.target.value)}
                  className="input"
                  placeholder="Email or phone for queries"
                />
              </div>
            </div>
          </section>

          {/* Sessions */}
          <section className="panel glass space-y-4">
            <div className="spread">
              <div>
                <h2 className="text-lg font-semibold text-text">
                  Sessions <span className="text-muted font-normal text-sm">(optional)</span>
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Break a multi-day program into individual sessions.
                </p>
              </div>
              <button type="button" onClick={addSession} disabled={sessions.length >= 100} className="btn">
                <Plus className="w-3.5 h-3.5" />
                Add session
              </button>
            </div>

            {sessions.length === 0 ? (
              <p className="text-sm text-muted">
                No sessions added. You can add sessions now or keep the program as a single event.
              </p>
            ) : (
              <div className="space-y-4">
                {sessions.map((session, index) => (
                  <div key={index} className="panel p-4">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-sm font-medium text-text inline-flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-lavender" />
                        Session {index + 1}
                      </p>
                      <button type="button" onClick={() => removeSession(index)} className="btn danger">
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor={`session-title-${index}`} className="label text-xs">
                          Session title
                        </label>
                        <input
                          id={`session-title-${index}`}
                          type="text"
                          value={session.title}
                          onChange={(e) => updateSession(index, 'title', e.target.value)}
                          className="input"
                          placeholder="e.g. Introduction & setup"
                        />
                      </div>
                      <div>
                        <label htmlFor={`session-date-${index}`} className="label text-xs">
                          Date
                        </label>
                        <input
                          id={`session-date-${index}`}
                          type="date"
                          value={session.session_date}
                          onChange={(e) => updateSession(index, 'session_date', e.target.value)}
                          className="input"
                        />
                      </div>
                      <div className="grid xl:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor={`session-start-${index}`} className="label text-xs">
                            Start
                          </label>
                          <div className="relative">
                            <input
                              id={`session-start-${index}`}
                              type="time"
                              value={session.start_time}
                              onChange={(e) => updateSession(index, 'start_time', e.target.value)}
                              className="input"
                            />
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`session-end-${index}`} className="label text-xs">
                            End
                          </label>
                          <div className="relative">
                            <input
                              id={`session-end-${index}`}
                              type="time"
                              value={session.end_time}
                              onChange={(e) => updateSession(index, 'end_time', e.target.value)}
                              className="input"
                            />
                          </div>
                        </div>
                      </div>
                      <div>
                        <label htmlFor={`session-venue-${index}`} className="label text-xs">
                          Venue <span className="text-muted font-normal">(optional)</span>
                        </label>
                        <input
                          id={`session-venue-${index}`}
                          type="text"
                          value={session.venue}
                          onChange={(e) => updateSession(index, 'venue', e.target.value)}
                          className="input"
                          placeholder="Room / hall"
                        />
                      </div>
                      <div>
                        <label htmlFor={`session-trainer-${index}`} className="label text-xs">
                          Trainer <span className="text-muted font-normal">(optional)</span>
                        </label>
                        <input
                          id={`session-trainer-${index}`}
                          type="text"
                          value={session.trainer_name}
                          onChange={(e) => updateSession(index, 'trainer_name', e.target.value)}
                          className="input"
                          placeholder="Trainer name"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Actions */}
          <div className="flex flex-col-reverse md:flex-row md:flex-wrap md:items-center md:justify-end gap-3 pb-8">
            <Link to="/dashboard/programs" className="btn">
              Cancel
            </Link>
            <button type="submit" disabled={isSaving} className="btn">
              <Save className="w-4 h-4" />
              {isSaving ? 'Saving…' : isEdit ? 'Save changes' : 'Save as draft'}
            </button>
            <button type="submit" value="submit" disabled={isSaving} className="btn primary">
              <Send className="w-4 h-4" />
              {isSaving ? 'Saving…' : 'Save & submit for review'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  )
}
