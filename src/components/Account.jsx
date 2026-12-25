import { useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import {
  GraduationCap,
  BookOpen,
  CalendarDays,
  ShieldCheck,
  ArrowRight,
  Check,
  UserRound,
  Building2,
  Layers,
  GraduationCap as YearIcon,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import api, { messageOf } from '@/services/api'
import { returnPath } from '@/services/programs'
import SpaceBackground from './space/SpaceBackground'
import { WARP_EVENT } from './space/engine'
import { GoogleSignInButton } from './GoogleSignInButton'
import { LoadingSkeleton, ErrorState } from './Glass'
import '@/space-auth.css'

export const roles = [
  ['student', 'Student', GraduationCap, 'Learn and take part'],
  ['faculty', 'Staff / Faculty', BookOpen, 'Teach and mentor'],
  ['organiser', 'Organiser', CalendarDays, 'Run events and clubs'],
  ['admin', 'Admin', ShieldCheck, 'Manage the platform'],
]

function SpaceField({ id, label, labelAction, icon: Icon, trailing, children }) {
  return (
    <div>
      {labelAction ? (
        <div className="space-label-row">
          <label htmlFor={id} className="space-field-label">
            {label}
          </label>
          {labelAction}
        </div>
      ) : (
        <label htmlFor={id} className="space-field-label">
          {label}
        </label>
      )}
      <div className="space-field-wrap">
        <Icon className="space-field-icon" aria-hidden="true" />
        {children}
        {trailing}
      </div>
    </div>
  )
}

function SpacePassword({ label, name, create = false, placeholder, labelAction }) {
  const [shown, setShown] = useState(false)
  const id = 'account-' + name
  return (
    <SpaceField
      id={id}
      label={label}
      labelAction={labelAction}
      icon={Lock}
      trailing={
        <button
          type="button"
          className="space-field-trailing"
          aria-label={(shown ? 'Hide ' : 'Show ') + label.toLowerCase()}
          aria-controls={id}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      }
    >
      <input
        className="space-field"
        type={shown ? 'text' : 'password'}
        name={name}
        id={id}
        aria-label={label}
        aria-describedby={create ? 'password-help' : undefined}
        placeholder={placeholder || (create ? 'Create a password' : 'Enter your password')}
        required
        minLength={create ? 10 : 1}
        maxLength={128}
        autoComplete={create ? 'new-password' : 'current-password'}
        style={{ paddingRight: '3rem' }}
      />
    </SpaceField>
  )
}

function trackHighlight(event) {
  if (event.pointerType !== 'mouse') return
  const bounds = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--glare-x', `${event.clientX - bounds.left}px`)
  event.currentTarget.style.setProperty('--glare-y', `${event.clientY - bounds.top}px`)
}

export function PersonalFields({ user = {}, role, space = false }) {
  if (space) {
    const hideYear = ['faculty', 'organiser', 'admin'].includes(role)
    return (
      <>
        <div className="space-pair-row">
          <SpaceField id="account-full_name" label="Full name" icon={UserRound}>
            <input
              name="full_name"
              id="account-full_name"
              aria-label="Full name"
              placeholder="Enter your full name"
              autoComplete="name"
              className="space-field"
              defaultValue={user.full_name}
              minLength={2}
              maxLength={90}
              required
            />
          </SpaceField>
          <SpaceField id="account-college" label="College" icon={Building2}>
            <input
              className="space-field"
              type="text"
              name="college"
              id="account-college"
              aria-label="College"
              autoComplete="organization"
              required
              maxLength={160}
              defaultValue={user.college || ''}
              placeholder="College name"
            />
          </SpaceField>
        </div>
        <div className={hideYear ? 'space-field-group' : 'space-academic-row'}>
          <SpaceField id="account-department_name" label="Department" icon={Layers}>
            <input
              className="space-field"
              name="department_name"
              id="account-department_name"
              aria-label="Department"
              required
              maxLength={120}
              defaultValue={user.department_name || ''}
              placeholder="Department name"
            />
          </SpaceField>
          {!hideYear && (
            <SpaceField
              id="account-academic_year"
              label="Academic year"
              icon={YearIcon}
              trailing={
                <ChevronDown
                  className="space-field-trailing space-field-trailing-static w-4 h-4"
                  aria-hidden="true"
                />
              }
            >
              <select
                name="academic_year"
                id="account-academic_year"
                aria-label="Academic year"
                required={role === 'student'}
                className="space-field"
                defaultValue={user.academic_year || ''}
              >
                <option value="">{!role || role === 'student' ? 'Select year' : 'Not applicable'}</option>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    Year {n}
                  </option>
                ))}
              </select>
            </SpaceField>
          )}
        </div>
      </>
    )
  }
  return (
    <>
      <label htmlFor="account-full_name">
        Full name
        <input
          name="full_name"
          id="account-full_name"
          aria-label="Full name"
          placeholder="Enter your full name"
          autoComplete="name"
          className="input"
          defaultValue={user.full_name}
          minLength={2}
          maxLength={90}
          required
        />
      </label>
      <label htmlFor="account-college">
        College
        <input
          className="input"
          type="text"
          name="college"
          id="account-college"
          aria-label="College"
          autoComplete="organization"
          required
          maxLength={160}
          defaultValue={user.college || ''}
          placeholder="College name"
        />
      </label>
      <div className={['faculty', 'organiser', 'admin'].includes(role) ? 'stack' : 'academic-fields'}>
        <label htmlFor="account-department_name">
          Department
          <input
            className="input"
            name="department_name"
            id="account-department_name"
            aria-label="Department"
            required
            maxLength={120}
            defaultValue={user.department_name || ''}
            placeholder="Department name"
          />
        </label>
        {!['faculty', 'organiser', 'admin'].includes(role) && <label htmlFor="account-academic_year">
          Academic year
          <select
            name="academic_year"
            id="account-academic_year"
            aria-label="Academic year"
            required={role === 'student'}
            className="input"
            defaultValue={user.academic_year || ''}
          >
            <option value="">{!role || role === 'student' ? 'Select year' : 'Not applicable'}</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                Year {n}
              </option>
            ))}
          </select>
        </label>}
      </div>
    </>
  )
}

export function Account({ create = false }) {
  const { user, isLoading, login, register, googleLogin, error, retry } = useAuth()
  const [entered, setEntered] = useState(null)
  const { state } = useLocation()
  const [pending, P] = useState(false)
  const [googleAuth, setGoogleAuth] = useState(null)
  const [forgot, setForgot] = useState(false)
  const [resetAuth, setResetAuth] = useState(null)
  const [notice, setNotice] = useState('')
  const [role, R] = useState(state?.role || (create ? 'student' : '')),
    [email, setEmail] = useState(state?.email || ''),
    [message, M] = useState(''),
    [busy, B] = useState(false)
  const cardRef = useRef(null)

  if (isLoading)
    return (
      <>
        <SpaceBackground />
        <div className="space-auth-wrap">
          <div className="space-glass">
            <LoadingSkeleton />
          </div>
        </div>
      </>
    )
  if (error)
    return (
      <>
        <SpaceBackground />
        <div className="space-auth-wrap">
          <div className="space-glass">
            <ErrorState error={error} retry={retry} />
          </div>
        </div>
      </>
    )
  if (user && (entered === user.id || (!create && !state?.switchAccount)))
    return <Navigate to={state?.from ? returnPath(state.from) : '/dashboard/' + user.role} replace />

  async function handleResetCredential(credential) {
    if (busy) return
    if (!role) return M('Choose your role first.')
    B(true)
    M('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/reset-password', {
        credential,
        role,
        checkOnly: true,
      })
      setResetAuth({ credential, email: data.email, role: data.role })
    } catch (err) {
      M(messageOf(err))
    } finally {
      B(false)
    }
  }

  async function handleGoogleCredential(credential) {
    if (busy) return
    if (!role) return M('Choose your role first.')
    B(true)
    M('')
    setNotice('')
    try {
      const form = cardRef.current?.querySelector('form')
      const draft = form ? Object.fromEntries(new FormData(form)) : {}
      const payload = {
        credential,
        role,
        ...(create
          ? {
              full_name: draft.full_name || '',
              college: draft.college || '',
              department_name: draft.department_name || '',
              academic_year: draft.academic_year || '',
            }
          : {}),
      }
      const result = await googleLogin(payload)
      if (result.needsProfile) {
        setGoogleAuth({
          credential,
          email: result.email,
          name: result.name || draft.full_name || '',
          role: result.role,
        })
        M('')
      } else if (result.pending) {
        setGoogleAuth(null)
        P(true)
        M('Request received. An administrator must approve this role before you can log in.')
      } else if (result.sessionFailed) {
        M(
          'Your account exists, but this session could not be confirmed. Open this site in your browser and try again.',
        )
      } else {
        setGoogleAuth(null)
        window.dispatchEvent(new Event(WARP_EVENT))
        setEntered(result.user.id)
      }
    } catch (err) {
      M(messageOf(err))
    } finally {
      B(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!role) return M('Choose your role first.')
    if (forgot && !resetAuth) return M('Verify your Google account first.')
    const form = e.currentTarget
    const invalid = Array.from(form.elements).find((field) => field.willValidate && !field.validity.valid)
    if (invalid) {
      const name =
        invalid.getAttribute('aria-label') || invalid.labels?.[0]?.textContent?.trim() || invalid.name
      M(name + ' — ' + invalid.validationMessage)
      invalid.focus()
      return
    }
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (forgot && resetAuth) {
      if (fields.password.trim().length < 10) {
        M('Password must contain at least 10 characters.')
        form.elements.namedItem('password').focus()
        return
      }
      if (fields.password !== fields.confirm_password) {
        M('Passwords do not match.')
        form.elements.namedItem('confirm_password').focus()
        return
      }
      B(true)
      M('')
      setNotice('')
      try {
        const { data } = await api.post('/auth/reset-password', {
          credential: resetAuth.credential,
          role,
          password: fields.password,
        })
        setEmail(data.email || resetAuth.email)
        setResetAuth(null)
        setForgot(false)
        setNotice(
          data.pending
            ? 'Password updated. Your account is still awaiting administrator approval.'
            : 'Password updated! Log in below with your new password.',
        )
      } catch (err) {
        M(messageOf(err))
      } finally {
        B(false)
      }
      return
    }
    if (!googleAuth && create && fields.password.trim().length < 10) {
      M('Password must contain at least 10 characters.')
      form.elements.namedItem('password').focus()
      return
    }
    B(true)
    M('')
    setNotice('')
    try {
      const result = googleAuth
        ? await googleLogin({
            ...fields,
            credential: googleAuth.credential,
            role,
          })
        : await (create ? register : login)({
            ...fields,
            role,
          })
      if (result.pending) {
        setGoogleAuth(null)
        P(true)
        M('Request received. An administrator must approve this role before you can log in.')
      } else if (result.sessionFailed) {
        M(
          'Your account exists, but this session could not be confirmed. Open this site in your browser and log in with the same email.',
        )
      } else {
        setGoogleAuth(null)
        window.dispatchEvent(new Event(WARP_EVENT))
        setEntered(result.user.id)
      }
    } catch (err) {
      M(messageOf(err))
    } finally {
      B(false)
    }
  }

  return (
    <>
      <SpaceBackground />
      <div className="space-auth-wrap">
        <section
          ref={cardRef}
          aria-labelledby="auth-title"
          onPointerMove={trackHighlight}
          className="space-glass"
          data-mode={create ? 'signup' : 'login'}
        >
          <header className="space-header">
            <div className="space-orbit-badge">
              <span className="space-orbit-ring" aria-hidden="true" />
              <img src="/mark.svg" alt="" width="46" height="46" className="space-old-logo" />
            </div>
            <p className="space-eyebrow">CampusConnect 3.0</p>
            <h1 id="auth-title" className="space-heading">
              {forgot ? 'Reset password' : create ? 'Create account' : 'Welcome Back'}
            </h1>
            <p className="space-subtitle">
              {forgot
                ? 'Verify your Google account to set a new password.'
                : 'Your Campus. Your Opportunities. One Connected Platform.'}
            </p>
          </header>

          {create && user && (
            <p className="space-note">
              Signed in as {user.full_name}. Registering an active account will switch dashboards.{' '}
              <Link className="space-switch-link" to="/dashboard">
                Return to dashboard
              </Link>
            </p>
          )}

          <form
            noValidate
            onSubmit={submit}
            aria-label={forgot ? 'Reset password' : create ? 'Create account' : 'Log in'}
            aria-busy={busy}
          >
            <fieldset className="space-role-fieldset" disabled={busy}>
              <legend className="space-role-legend">Choose your role</legend>
              <div className="space-role-grid">
                {roles.map(([k, l, Icon, tagline]) => {
                  const selected = role === k
                  return (
                    <label
                      key={k}
                      htmlFor={'role-' + k}
                      className="space-role-card"
                      data-selected={selected}
                    >
                      <input
                        className="space-role-radio"
                        type="radio"
                        id={'role-' + k}
                        aria-label={l}
                        name="role"
                        required
                        value={k}
                        checked={selected}
                        onChange={() => {
                          R(k)
                          P(false)
                          setGoogleAuth(null)
                          setResetAuth(null)
                          M('')
                          setNotice('')
                        }}
                      />
                      <span className="space-role-icon">
                        <Icon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="space-role-check" aria-hidden="true">
                        <Check className="w-3 h-3" strokeWidth={3.5} />
                      </span>
                      <span className="space-role-name">{l}</span>
                      <span className="space-role-tagline">{tagline}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {!forgot && (create || role) && (
              <div className="space-mode-tabs" role="navigation" aria-label="Sign in or create account">
                <Link
                  to="/login"
                  state={{ role, email, switchAccount: create }}
                  className="space-mode-tab"
                  aria-current={!create ? 'page' : undefined}
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  state={{ role, email, switchAccount: create }}
                  className="space-mode-tab"
                  aria-current={create ? 'page' : undefined}
                >
                  Sign up
                </Link>
              </div>
            )}

            {(create || role) && !pending ? (
              <div className="space-form-panel space-field-group">
                {notice && (
                  <p role="status" className="space-status">
                    {notice}
                  </p>
                )}
                {forgot ? (
                  <>
                    {resetAuth ? (
                      <>
                        <div className="space-google-chip">
                          <span>
                            Google verified: <strong>{resetAuth.email}</strong>
                          </span>
                          <button
                            type="button"
                            className="space-google-reset"
                            onClick={() => {
                              setResetAuth(null)
                              M('')
                            }}
                          >
                            Change
                          </button>
                        </div>
                        <SpacePassword
                          label="New password"
                          name="password"
                          create
                          placeholder="Enter new password"
                        />
                        <SpacePassword
                          label="Confirm new password"
                          name="confirm_password"
                          create
                          placeholder="Re-enter new password"
                        />
                        <small id="password-help" className="space-hint">
                          Use 10–128 characters. Resetting your password signs out older sessions.
                        </small>
                      </>
                    ) : (
                      <>
                        <GoogleSignInButton
                          mode="signin"
                          disabled={busy}
                          onCredential={handleResetCredential}
                          onError={M}
                        />
                        <small className="space-hint">
                          Sign in with the Google account matching your registered{' '}
                          {role === 'faculty' ? 'staff' : role} email to reset your password instantly.
                          Non-Google accounts can ask an administrator for help.
                        </small>
                      </>
                    )}
                    {message && (
                      <p role="alert" className="space-alert">
                        <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{message}</span>
                      </p>
                    )}
                    {resetAuth && (
                      <button type="submit" className="space-btn-primary" disabled={busy}>
                        {busy && <LoaderCircle className="w-4 h-4 space-spin" aria-hidden="true" />}
                        <span>{busy ? 'Please wait…' : 'Update password'}</span>
                        {!busy && <ArrowRight className="space-btn-arrow w-4 h-4" aria-hidden="true" />}
                      </button>
                    )}
                    <button
                      type="button"
                      className="space-google-reset"
                      style={{ justifySelf: 'center', marginTop: '0.25rem' }}
                      onClick={() => {
                        setForgot(false)
                        setResetAuth(null)
                        M('')
                      }}
                    >
                      Back to log in
                    </button>
                  </>
                ) : googleAuth ? (
                  <>
                    <div className="space-google-chip">
                      <span>
                        Google verified: <strong>{googleAuth.email}</strong>
                      </span>
                      <button
                        type="button"
                        className="space-google-reset"
                        onClick={() => {
                          setGoogleAuth(null)
                          M('')
                        }}
                      >
                        Change
                      </button>
                    </div>
                    <small className="space-hint">
                      Complete your profile once to finish creating your {role === 'faculty' ? 'staff' : role} account.
                    </small>
                    <PersonalFields user={{ full_name: googleAuth.name }} role={role} space />
                  </>
                ) : (
                  <>
                    <GoogleSignInButton
                      mode={create ? 'signup' : 'signin'}
                      disabled={busy}
                      onCredential={handleGoogleCredential}
                      onError={M}
                    />
                    <div className="space-divider">or continue with email</div>
                    {!create && (
                      <small className="space-hint">
                        Use the email and password you registered for this role.
                      </small>
                    )}
                    {create && <PersonalFields role={role} space />}
                    <div className={create ? 'space-pair-row' : 'space-field-group'}>
                      <SpaceField id="account-email" label="Email ID" icon={Mail}>
                        <input
                          key={notice ? 'prefilled-' + email : 'default-email'}
                          className="space-field"
                          name="email"
                          defaultValue={notice ? email : state?.email || ''}
                          onChange={(event) => setEmail(event.target.value)}
                          id="account-email"
                          aria-label="Email ID"
                          type="email"
                          inputMode="email"
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder="Enter your email"
                          maxLength={254}
                          required
                        />
                      </SpaceField>
                      <SpacePassword
                        label="Password"
                        name="password"
                        create={create}
                        labelAction={
                          !create ? (
                            <button
                              type="button"
                              className="space-forgot-link"
                              onClick={() => {
                                setForgot(true)
                                setResetAuth(null)
                                M('')
                                setNotice('')
                              }}
                            >
                              Forgot password?
                            </button>
                          ) : null
                        }
                      />
                    </div>
                    {create && (
                      <small id="password-help" className="space-hint">
                        Use 10–128 characters. If you already registered, your original password signs you in
                        without changing your profile.
                      </small>
                    )}
                  </>
                )}
                {!forgot && (create || googleAuth) && role && role !== 'student' && (
                  <small className="space-hint">
                    {role === 'admin'
                      ? 'The first admin account is activated automatically; additional admins require approval.'
                      : 'This role requires approval.'}
                  </small>
                )}
                {!forgot && message && (
                  <p role="alert" className="space-alert">
                    <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{message}</span>
                  </p>
                )}
                {!forgot && (
                  <button type="submit" className="space-btn-primary" disabled={busy}>
                    {busy && <LoaderCircle className="w-4 h-4 space-spin" aria-hidden="true" />}
                    <span>
                      {busy
                        ? 'Please wait…'
                        : googleAuth
                          ? 'Finish sign up'
                          : create
                            ? 'Sign up'
                            : 'Log in'}
                    </span>
                    {!busy && <ArrowRight className="space-btn-arrow w-4 h-4" aria-hidden="true" />}
                  </button>
                )}
              </div>
            ) : !role && !create ? (
              forgot ? (
                <div className="space-form-panel space-field-group">
                  <p className="space-note" style={{ marginTop: 0 }}>
                    Select your role above, then verify your Google account to reset your password.
                  </p>
                  <button
                    type="button"
                    className="space-google-reset"
                    style={{ justifySelf: 'center' }}
                    onClick={() => {
                      setForgot(false)
                      setResetAuth(null)
                      M('')
                    }}
                  >
                    Back to log in
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', justifyItems: 'center', gap: '0.4rem', marginTop: '0.75rem' }}>
                  <p className="space-note" style={{ marginTop: 0 }}>
                    Select a role to sign in with Google or email.
                  </p>
                  <button
                    type="button"
                    className="space-forgot-link"
                    onClick={() => {
                      setForgot(true)
                      setResetAuth(null)
                      M('')
                      setNotice('')
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )
            ) : null}
          </form>

          {pending && (
            <p role="status" className="space-status" style={{ marginTop: '1rem' }}>
              {message}
            </p>
          )}

          <p className="space-switch-row">
            {create ? 'Already registered?' : 'New to CampusConnect?'}
            <Link
              className="space-switch-link"
              to={create ? '/login' : '/register'}
              state={{ role, email, switchAccount: create }}
            >
              {create ? 'Log in' : 'Sign up for this role'}
            </Link>
          </p>
        </section>
      </div>
    </>
  )
}
