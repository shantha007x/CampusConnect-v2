import { Career, MapView } from './Career'
import { Attachment, encode, Scanner } from './Media'
import { useState, useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import QR from 'qrcode'
import { useData } from './services/useData'
import api, { messageOf } from './services/api'
import { getStored } from './services/programs'
import { useAuth } from './context/AuthContext'
import { Data, GlassModal } from './components/Glass'
const date = (x) =>
  new Date(x).toLocaleString(getStored('ccLang', 'en-IN'), {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const labels = {
  calendar: 'Campus calendar',
  notifications: 'Your inbox',
  attendance: 'Event attendance',
  certificates: 'Certificate wallet',
  verify: 'Verify certificate',
  insights: 'Institution insights',
  identity: 'Student ID',
  career: 'Career studio',
  hub: 'Campus hub',
  assistant: 'Campus assistant',
}
const tamil = {
  calendar: 'நாட்காட்டி',
  notifications: 'அறிவிப்புகள்',
  attendance: 'வருகைப் பதிவு',
  certificates: 'சான்றிதழ்கள்',
  verify: 'சான்றிதழ் சரிபார்ப்பு',
  insights: 'புள்ளிவிவரங்கள்',
  identity: 'மாணவர் அடையாளம்',
  career: 'தொழில் வழிகாட்டி',
  hub: 'வளாக மையம்',
  assistant: 'வளாக உதவியாளர்',
}
function Code({ value }) {
  const [url, set] = useState('')
  useEffect(() => {
    QR.toDataURL(value, { width: 220 })
      .then(set)
      .catch(() => set('error'))
  }, [value])
  return url === 'error' ? (
    <p>QR unavailable</p>
  ) : (
    url && <img src={url} alt="Verification QR" width="220" />
  )
}
function save(name, text) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
function Calendar({ events, user }) {
  const [mode, M] = useState('Month'),
    [start, S] = useState(new Date()),
    [filter, F] = useState(''),
    [mine, P] = useState(false)
  const a = new Date(start)
  a.setHours(0, 0, 0, 0)
  if (mode === 'Month') a.setDate(1)
  if (mode === 'Week') a.setDate(a.getDate() - a.getDay())
  const shift = (n) => {
    let b = new Date(a)
    if (mode === 'Month') b.setMonth(b.getMonth() + n)
    else b.setDate(b.getDate() + n * (mode === 'Week' ? 7 : 1))
    return b
  }
  const b = shift(1)
  const rows = events
    .filter(
      (e) =>
        (!mine ||
          e.created_by === user.id ||
          e.registrations.some((x) => x.status === 'registered')) &&
        (!filter || filter === e.department?.name),
    )
    .flatMap((e) => [
      e,
      ...(e.sessions || [])
        .filter((s) => s?.session_date)
        .map((s) => ({
          ...e,
          title: e.title + ' · ' + s.title,
          start_date: s.session_date.slice(0, 10) + 'T' + s.start_time,
          end_date: s.session_date.slice(0, 10) + 'T' + s.end_time,
          key: s.id,
          venue: s.venue || e.venue,
        })),
    ])
    .filter((e) => {
      const t = new Date(e.start_date)
      return t >= a && t < b
    })
    .sort((x, y) => new Date(x.start_date) - new Date(y.start_date))
  const iso = (t) =>
    new Date(t).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const exportCal = () =>
    save(
      'campus.ics',
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//CampusConnect//EN',
        ...rows.flatMap((e) => [
          'BEGIN:VEVENT',
          'UID:' + (e.key || e.id) + '@campus',
          'DTSTAMP:' + iso(Date.now()),
          'DTSTART:' + iso(e.start_date),
          ...(e.end_date && Number.isFinite(Date.parse(e.end_date))
            ? ['DTEND:' + iso(e.end_date)]
            : []),
          'SUMMARY:' +
            e.title.replace(/[\r\n]/g, ' ').replace(/([,;\\])/g, '\\$1'),
          'END:VEVENT',
        ]),
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
  return (
    <>
      <div className="actions">
        <select
          aria-label="Period"
          value={mode}
          onChange={(e) => M(e.target.value)}
        >
          {['Month', 'Week', 'Day'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Department"
          value={filter}
          onChange={(e) => F(e.target.value)}
        >
          <option value="">All departments</option>
          {[...new Set(events.map((e) => e.department?.name).filter(Boolean))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button className="btn" onClick={() => P(!mine)}>
          {mine ? 'Show all' : 'Only mine'}
        </button>
        <button className="btn" disabled={!rows.length} onClick={exportCal}>
          Export ICS
        </button>
      </div>
      <div className="spread">
        <button
          className="btn"
          aria-label="Previous"
          onClick={() => S(shift(-1))}
        >
          ←
        </button>
        <strong>
          {a.toLocaleDateString(getStored('ccLang', 'en-IN'), {
            month: 'long',
            year: 'numeric',
            day: mode === 'Month' ? undefined : 'numeric',
          })}
        </strong>
        <button className="btn" aria-label="Next" onClick={() => S(b)}>
          →
        </button>
      </div>
      {!rows.length && <p>No events in this period.</p>}
      {rows.map((e) => (
        <Link
          className="panel stack"
          key={e.key || e.id}
          to={'/programs/' + e.id}
        >
          <small>
            {date(e.start_date)} · {e.venue}
          </small>
          <strong>{e.title}</strong>
          {mine &&
            rows.some(
              (o) =>
                o.id !== e.id &&
                o.end_date &&
                e.end_date &&
                new Date(o.start_date) < new Date(e.end_date) &&
                new Date(o.end_date) > new Date(e.start_date),
            ) && <span>Schedule conflict</span>}
        </Link>
      ))}
    </>
  )
}
function Records({ rows, user, wallet, act }) {
  const [pass, set] = useState(''),
    [program, P] = useState(''),
    [cert, C] = useState(null)
  const staff = user.role !== 'student'
  const list = rows.filter(
    (r) => (!program || program === r.program.id) && (!wallet || r.attendance),
  )
  const link = (id) => location.origin + '/verify/' + id
  return (
    <>
      {staff && (
        <div className="actions">
          <select
            aria-label="Program"
            value={program}
            onChange={(e) => P(e.target.value)}
          >
            <option value="">All programs</option>
            {[...new Map(rows.map((r) => [r.program.id, r.program.title]))].map(
              ([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ),
            )}
          </select>
          <button
            className="btn"
            onClick={() =>
              save(
                'attendance.csv',
                [
                  'Registration,Program,Checked',
                  ...list.map((r) =>
                    [r.id, r.program.id, r.attendance?.checked].join(','),
                  ),
                ].join('\n'),
              )
            }
          >
            Export CSV
          </button>
        </div>
      )}
      {staff && !wallet && program && (
        <form
          className="actions"
          onSubmit={(e) => {
            e.preventDefault()
            act('/scan', { program, pass: e.target.pass.value.trim() })
          }}
        >
          <input
            required
            name="pass"
            placeholder="Scan with QR reader or paste pass"
            aria-label="Pass"
          />
          <Scanner onCode={(pass) => act('/scan', { program, pass })} />
          <button className="btn primary">Check in</button>
        </form>
      )}
      {!list.length && (
        <p>
          {wallet
            ? 'No attendance records for certificates yet.'
            : 'No confirmed registrations yet.'}
        </p>
      )}
      {list.map((r) => {
        const c = r.attendance?.certificates.find((x) => !x.revoked)
        return (
          <article className="panel stack" key={r.id} onPointerMove={tilt}>
            <small>
              {r.user.full_name} · {date(r.program.start_date)}
            </small>
            <h3>{r.program.title}</h3>
            <p>
              {r.attendance
                ? 'Present · ' + date(r.attendance.checked)
                : 'Awaiting check-in'}
            </p>
            {!wallet &&
              r.attendance &&
              (staff ? (
                r.attendance.feedback && (
                  <p>
                    Feedback · {r.attendance.rating}/5 · {r.attendance.feedback}
                  </p>
                )
              ) : (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    act('/feedback/' + r.id, {
                      rating: Number(e.target.rating.value),
                      feedback: e.target.feedback.value,
                    })
                  }}
                >
                  <label>
                    Rate this event
                    <select
                      name="rating"
                      defaultValue={r.attendance.rating || 5}
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <textarea
                    aria-label="Feedback"
                    name="feedback"
                    defaultValue={r.attendance.feedback || ''}
                    maxLength={2000}
                    required
                    placeholder="Your feedback is visible to the organiser and admins"
                  />
                  <button className="btn">Save feedback</button>
                </form>
              ))}
            <div className="actions">
              {!wallet && !staff && !r.attendance && (
                <button
                  className="btn"
                  onClick={() => act('/pass/' + r.id, {}, (d) => set(d.pass))}
                >
                  Get check-in QR
                </button>
              )}
              {wallet && (
                <>
                  {c && (
                    <button className="btn" onClick={() => C({ ...r, ...c })}>
                      View certificate
                    </button>
                  )}
                  {staff && (
                    <button
                      className="btn"
                      onClick={() => {
                        if (!c || confirm('Revoke certificate?'))
                          act('/certificates/' + r.id, {
                            action: c ? 'revoke' : 'issue',
                          })
                      }}
                    >
                      {c ? 'Revoke' : 'Issue certificate'}
                    </button>
                  )}
                  {r.attendance.certificates
                    .filter((x) => x.revoked)
                    .map((x) => (
                      <small key={x.id}>Revoked {date(x.revoked)}</small>
                    ))}
                </>
              )}
            </div>
          </article>
        )
      })}
      {pass && (
        <GlassModal title="Valid for 90 seconds" onClose={() => set('')}>
          <Code value={pass} />
          <textarea aria-label="Pass" readOnly value={pass} />
        </GlassModal>
      )}
      {cert && (
        <GlassModal title="Certificate" onClose={() => C(null)}>
          <div className="award stack">
            <small>CampusConnect · Certificate of participation</small>
            <h2>{cert.user.full_name}</h2>
            <p>Participated in {cert.program.title}</p>
            <p>Issued {date(cert.issued)}</p>
            <Code value={link(cert.id)} />
            <a href={link(cert.id)}>{cert.id}</a>
          </div>
          <button className="btn" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </GlassModal>
      )}
    </>
  )
}
const personal = ['Skills', 'Projects', 'Applications', 'Resume', 'Timetable']
const official = [
  'Announcements',
  'Resources',
  'Assignments',
  'Opportunities',
  'Map',
]
const groups = [
  'Community',
  'Marketplace',
  'Lost and found',
  'Study groups',
  'Clubs',
  'Department',
  'Messages',
]
const allBoards = [...official, ...groups, ...personal]
function Hub({ user }) {
  const [params, set] = useSearchParams()
  const rawKind = params.get('board') || 'Community'
  const kind = allBoards.includes(rawKind) ? rawKind : 'Community',
    peer = params.get('peer') || ''
  const dm = kind === 'Messages'
  const path = '/entries/' + encodeURIComponent(kind)
  const [search, S] = useState(''),
    [error, E] = useState(''),
    [revision, R] = useState(0),
    [data, D] = useState(null),
    [sending, setSending] = useState(false)
  const can =
    kind === 'Map'
      ? user.role === 'admin'
      : !official.includes(kind) || user.role !== 'student'
  const key = JSON.stringify([user.id, kind, peer])
  useEffect(() => {
    let done = false,
      timer
    const controller = new AbortController()
    const poll = async () => {
      let delay = 3000
      let stopPolling = false
      try {
        const res = await api.get('/campus' + path, {
          params: { peer },
          signal: controller.signal,
        })
        if (!done) D({ key, items: res.data.items })
      } catch (e) {
        if (!done && !controller.signal.aborted) {
          D({ key, error: messageOf(e) })
          if ([401, 403, 404].includes(e?.response?.status)) stopPolling = true
          else delay = 10000
        }
      } finally {
        if (!done && !stopPolling && groups.includes(kind))
          timer = setTimeout(poll, delay)
      }
    }
    if (!dm || peer) poll()
    return () => {
      done = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, key, dm, kind, peer, revision])
  async function change(e, id) {
    e.preventDefault()
    if (sending) return
    const form = e.currentTarget
    E('')
    setSending(true)
    try {
      if (id) await api.delete('/campus/entries/' + id)
      else {
        await api.post('/campus' + path, {
          ...Object.fromEntries(new FormData(form)),
          file: await encode(form.elements.imageInput?.files?.[0]),
          peer,
        })
        form.reset()
      }
      R((x) => x + 1)
    } catch (err) {
      E(err.response || err.isAxiosError ? messageOf(err) : err.message)
    } finally {
      setSending(false)
    }
  }
  const items =
    data?.key === key
      ? data.items?.filter((i) =>
          (i.title + i.body + i.author.full_name)
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
      : null
  return (
    <>
      <div className="actions">
        <select
          aria-label="Board"
          value={kind}
          onChange={(e) => {
            set({ board: e.target.value })
            S('')
            E('')
          }}
        >
          {[official, groups, personal].map((list, i) => (
            <optgroup
              key={i}
              label={['Institution', 'Social', 'Private notebook'][i]}
            >
              {list.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <input
          type="search"
          aria-label="Search board"
          placeholder="Search latest 100"
          value={search}
          onChange={(e) => S(e.target.value)}
        />
      </div>
      <p>
        {personal.includes(kind)
          ? 'Private notebook · only you'
          : dm
            ? 'Private messages · Your contact ID is ' + (user.contact_id || user.id)
            : kind === 'Department'
              ? 'Visible to your department'
              : 'Visible to signed-in campus members'}
      </p>
      {dm && (
        <form
          className="actions"
          onSubmit={(e) => {
            e.preventDefault()
            set({ board: kind, peer: e.target.peer.value.trim() })
          }}
        >
          <input
            key={peer}
            name="peer"
            aria-label="Contact ID"
            inputMode="numeric"
            placeholder="6-digit Contact ID"
            defaultValue={peer}
            required
          />
          <button className="btn">Open conversation</button>
        </form>
      )}
      {(!dm || peer) && (
        <>
          {can && (
            <form className="panel stack" key={key} onSubmit={change}>
              <input
                name="title"
                aria-label="Title"
                placeholder={
                  kind === 'Map' ? 'Verified facility name' : 'Title'
                }
                required
                maxLength={200}
              />
              <textarea
                required
                name="body"
                aria-label="Details"
                maxLength={5000}
                placeholder={
                  kind === 'Map'
                    ? 'Institution verified latitude, longitude'
                    : 'Details'
                }
              />
              <label>
                Attach JPEG or PNG · 2 MiB
                <input
                  id="imageInput"
                  type="file"
                  accept="image/png,image/jpeg"
                />
              </label>
              <button className="btn primary" disabled={sending}>
                {sending
                  ? 'Sending…'
                  : dm
                    ? 'Send'
                    : personal.includes(kind)
                      ? 'Save note'
                      : 'Publish'}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          {kind === 'Map' && items && <MapView items={items} />}
          {!items ? (
            <p>{data?.key === key ? data.error : 'Loading…'}</p>
          ) : !items.length ? (
            <p>No matching entries.</p>
          ) : (
            items.map((i) => (
              <article className="panel stack" key={i.id} onPointerMove={tilt}>
                <small>
                  {i.author.full_name} · {date(i.created)}
                </small>
                <h3>{i.title}</h3>
                {i.hasImage && (
                  <Attachment id={i.id} peer={peer} title={i.title} />
                )}
                <p style={{ whiteSpace: 'pre-wrap' }}>{i.body}</p>
                <div className="actions">
                  {kind === 'Map' && (
                    <a
                      className="btn"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={
                        'https://www.google.com/maps/search/?api=1&query=' +
                        encodeURIComponent(i.body)
                      }
                    >
                      Open map
                    </a>
                  )}
                  {i.authorId === user.id ||
                  (user.role === 'admin' && !dm && kind !== 'Department') ? (
                    <button
                      className="btn"
                      disabled={sending}
                      onClick={(e) => {
                        if (confirm('Delete entry?')) change(e, i.id)
                      }}
                    >
                      Delete
                    </button>
                  ) : (
                    !dm && (
                      <button
                        className="btn"
                        onClick={() =>
                          set({ board: 'Messages', peer: i.author_contact_id || i.authorId })
                        }
                      >
                        Message author
                      </button>
                    )
                  )}
                </div>
              </article>
            ))
          )}
        </>
      )}
    </>
  )
}
function Assistant({ act }) {
  const [history, H] = useState([])
  return (
    <>
      <p>
        Search published program titles. Try a subject such as robotics. Keep
        personal details out of questions.
      </p>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const question = form.question.value
          act('/ask', { question, consent: form.consent.checked }, (d) => {
            H((old) => [{ question, ...d }, ...old])
            form.reset()
          })
        }}
      >
        <input
          name="question"
          aria-label="Question"
          required
          maxLength={600}
          placeholder="Find a program"
        />
        <label>
          <input type="checkbox" name="consent" /> Allow the configured AI
          provider to receive my question and matching public events
        </label>
        <button className="btn primary">Ask</button>
      </form>
      {history.length > 0 && (
        <button className="btn" onClick={() => H([])}>
          Clear chat
        </button>
      )}
      {history.map((d, i) => (
        <article key={i} className="panel stack">
          <strong>{d.question}</strong>
          <p style={{ whiteSpace: 'pre-wrap' }}>{d.answer}</p>
          {d.events.map((e) => (
            <Link key={e.id} to={'/programs/' + e.id}>
              {e.title} · {date(e.start_date)}
            </Link>
          ))}
        </article>
      ))}
    </>
  )
}
export default function Campus({ page }) {
  const { id } = useParams(),
    { user } = useAuth()
  const endpoint = {
    calendar: 'calendar',
    verify: 'verify/' + id,
    attendance: 'attendance',
    certificates: 'attendance',
    notifications: 'notifications',
    insights: 'insights',
  }[page]
  const query = useData(
    endpoint && '/campus/' + endpoint,
    page === 'insights' && '/departments',
  )
  const [proof, V] = useState(null)
  const [error,E]=useState(""),
    [busy, B] = useState(false)
  async function act(path, body = {}, done) {
    if (busy) return
    E('')
    B(true)
    try {
      const res = await api.post('/campus' + path, body)
      if (done) done(res.data)
      else query.reload()
    } catch (e) {
      E(messageOf(e))
    } finally {
      B(false)
    }
  }
  return (
    <section
      className={'studio stack ' + (page === 'verify' ? 'wrap page' : '')}
    >
      <small className="eyebrow">CampusConnect / 03</small>
      <h1>{(getStored('ccLang', 'en-IN') === 'ta-IN' ? tamil : labels)[page]}</h1>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Working…</p>}
      <Data query={query}>
        {(d) => {
          switch (page) {
            case 'calendar':
              return <Calendar events={d.events} user={user} />
            case 'attendance':
            case 'certificates':
              return (
                <Records
                  rows={d.rows}
                  user={user}
                  wallet={page === 'certificates'}
                  act={act}
                />
              )
            case 'notifications':
              return (
                <>
                  {d.items.some((i) => !i.approval && !i.read) && (
                    <button className="btn" onClick={() => act('/read')}>
                      Mark all as read
                    </button>
                  )}
                  {!d.items.length && <p>No notifications yet.</p>}
                  {d.items.map((i) => (
                    <article key={i.id} className="panel">
                      <small>
                        {i.approval ? 'Pending approval' : i.read ? 'Read' : 'New'} · {date(i.created)}
                      </small>
                      <p>{i.text}</p>
                      {i.approval && <Link className="btn" to="/dashboard/admin">Review requests</Link>}
                    </article>
                  ))}
                </>
              )
            case 'verify':
              return (
                <article className="panel">
                  <h2>{d.valid ? 'Valid' : 'Revoked'}</h2>
                  {d.title} · {date(d.issued)}
                  <p>
                    This verifies the record only. Confirm the holder with the
                    issuer.
                  </p>
                </article>
              )
            case 'identity':
              return user.role === 'student' ? (
                <article className="panel stack">
                  <h2>{user.full_name}</h2>
                  {user.department?.name} · Year {user.academic_year} · Active
                  <code>{user.id}</code>
                  <p>
                    Account details are self-reported. Share this single-use
                    pass only with staff.
                  </p>
                  <button
                    className="btn"
                    onClick={() => act('/identity', {}, V)}
                  >
                    Generate 90-second pass
                  </button>
                  {proof?.code && (
                    <>
                      <Code value={proof.code} />
                      <code>{proof.code}</code>
                    </>
                  )}
                </article>
              ) : (
                <form
                  className="panel stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    V(null)
                    act(
                      '/identity/check',
                      { code: e.target.code.value.trim() },
                      V,
                    )
                  }}
                >
                  <input
                    name="code"
                    required
                    aria-label="Student pass"
                    placeholder="Paste student pass"
                  />
                  <Scanner
                    onCode={(code) => {
                      V(null)
                      act('/identity/check', { code }, V)
                    }}
                  />
                  <button className="btn primary">Verify account</button>
                  {proof?.student && (
                    <p>
                      Active account · {proof.student.full_name} ·{' '}
                      {proof.student.department?.code} · Year{' '}
                      {proof.student.academic_year}. Profile fields are
                      self-reported.
                    </p>
                  )}
                </form>
              )
            case 'insights':
              return (
                <>
                  <div className="actions">
                    {d.totals.map((x) => (
                      <div className="panel" key={x.name}>
                        {x.name} records<h2>{x.count}</h2>
                      </div>
                    ))}
                  </div>
                  <Link className="btn" to="/dashboard/admin">Manage accounts and access requests</Link>
                </>
              )
            case 'career':
              return <Career user={user} />
            case 'hub':
              return <Hub user={user} />
            case 'assistant':
              return <Assistant act={act} />
          }
        }}
      </Data>
    </section>
  )
}
function tilt(e) {
  if (e.pointerType !== 'mouse') return
  const el = e.currentTarget,
    b = el.getBoundingClientRect(),
    x = (e.clientX - b.left) / b.width,
    y = (e.clientY - b.top) / b.height
  el.style.setProperty('--mx', 100 * x + '%')
  el.style.setProperty('--my', 100 * y + '%')
  el.style.setProperty('--rx', (0.5 - y) * 4 + 'deg')
  el.style.setProperty('--ry', (x - 0.5) * 4 + 'deg')
}
