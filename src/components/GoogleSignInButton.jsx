import { useEffect, useRef, useState } from 'react'

export const DEFAULT_GOOGLE_CLIENT_ID =
  '742596362232-qaqcu984028po8rhpvsvr8olilsuvmbb.apps.googleusercontent.com'

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let gisPromise = null

function loadGoogleScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'))
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (gisPromise) return gisPromise
  gisPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google), { once: true })
      existing.addEventListener('error', () => reject(new Error('GIS load failed')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve(window.google)
    script.onerror = () => {
      gisPromise = null
      reject(new Error('GIS load failed'))
    }
    document.head.appendChild(script)
  })
  return gisPromise
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  )
}

export function GoogleSignInButton({ mode = 'signin', disabled = false, onCredential, onError }) {
  const shellRef = useRef(null)
  const hostRef = useRef(null)
  const onCredentialRef = useRef(onCredential)
  const onErrorRef = useRef(onError)
  const [status, setStatus] = useState('loading')
  const [scale, setScale] = useState({ x: 1, y: 1.2 })
  const label = mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'

  useEffect(() => {
    onCredentialRef.current = onCredential
    onErrorRef.current = onError
  }, [onCredential, onError])

  useEffect(() => {
    let active = true
    const clientId =
      import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || DEFAULT_GOOGLE_CLIENT_ID
    loadGoogleScript()
      .then((google) => {
        if (!active || !hostRef.current || !shellRef.current) return
        if (!google?.accounts?.id) {
          setStatus('unavailable')
          return
        }
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) {
              onCredentialRef.current?.(response.credential)
            } else {
              onErrorRef.current?.('Google sign-in was cancelled. Try again.')
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        })
        const available = Math.floor(shellRef.current.clientWidth || 320)
        const gisWidth = Math.min(400, Math.max(240, available))
        hostRef.current.innerHTML = ''
        google.accounts.id.renderButton(hostRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: gisWidth,
        })
        setScale({
          x: Math.max(1, available / gisWidth),
          y: 1.25,
        })
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('unavailable')
      })
    return () => {
      active = false
    }
  }, [mode])

  return (
    <div className="space-google-wrap" data-disabled={disabled || status !== 'ready' || undefined}>
      <div ref={shellRef} className="space-google-shell">
        <div className="space-google-visual" aria-hidden="true">
          <span className="space-google-icon">
            <GoogleMark />
          </span>
          <span className="space-google-label">
            {status === 'loading' ? 'Loading Google…' : label}
          </span>
        </div>
        <div
          ref={hostRef}
          className="space-google-overlay"
          style={{ transform: `scale(${scale.x.toFixed(3)}, ${scale.y.toFixed(3)})` }}
          aria-label={label}
        />
      </div>
      {status === 'unavailable' && (
        <small className="space-hint">
          Google sign-in is unavailable right now. Use email and password below.
        </small>
      )}
    </div>
  )
}
