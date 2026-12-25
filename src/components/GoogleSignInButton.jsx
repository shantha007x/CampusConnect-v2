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

export function GoogleSignInButton({ mode = 'signin', disabled = false, onCredential, onError }) {
  const hostRef = useRef(null)
  const onCredentialRef = useRef(onCredential)
  const onErrorRef = useRef(onError)
  const [status, setStatus] = useState('loading')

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
        if (!active || !hostRef.current) return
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
        const available = Math.floor(hostRef.current.clientWidth || 320)
        const width = Math.min(400, Math.max(240, available))
        hostRef.current.innerHTML = ''
        google.accounts.id.renderButton(hostRef.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          shape: 'pill',
          logo_alignment: 'left',
          width,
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
    <div className="space-google-wrap" data-disabled={disabled || undefined}>
      <div
        ref={hostRef}
        className="space-google-btn"
        aria-label={mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
      />
      {status === 'loading' && (
        <small className="space-hint">Loading Google sign-in…</small>
      )}
      {status === 'unavailable' && (
        <small className="space-hint">
          Google sign-in is unavailable right now. Use email and password below.
        </small>
      )}
    </div>
  )
}
