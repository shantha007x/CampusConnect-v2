import { createContext, useState, useEffect, useContext } from 'react'
import api, { messageOf, getSession, setSession } from '@/services/api'
const Auth = createContext(null)
export const useAuth = () => useContext(Auth)
export function AuthProvider({ children }) {
  const [user, U] = useState(null),
    [isLoading, L] = useState(true),
    [error, E] = useState(''),
    [version, V] = useState(0)
  useEffect(() => {
    try {
      localStorage.removeItem('cc_token')
    } catch {
      console.warn('Local storage unavailable.')
    }
    const c = new AbortController()
    L(true)
    E('')
    api
      .get('/auth/me', { signal: c.signal })
      .then(({ data }) => {
        if (!c.signal.aborted) {
          U(data.user)
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) E(messageOf(e))
      })
      .finally(() => {
        if (!c.signal.aborted) L(false)
      })
    return () => c.abort()
  }, [version])
  useEffect(() => {
    let checking = false
    const id = api.interceptors.response.use(undefined, async (err) => {
      const token = getSession()
      if (
        !checking &&
        token &&
        err.response?.status === 401 &&
        !err.config?.url?.startsWith('/auth/') &&
        err.config?.headers?.['X-Campus-Session'] === token
      ) {
        checking = true
        try {
          const { data } = await api.get('/auth/me')
          if (getSession() === token && !data.user) {
            setSession(null)
            U(null)
          }
        } catch (failure) {
          if (getSession() === token) E(messageOf(failure))
        } finally {
          checking = false
        }
      }
      throw err
    })
    return () => api.interceptors.response.eject(id)
  }, [])
  async function enter(path, fields) {
    const { data } = await api.post('/auth/' + path, fields)
    if (data.pending || data.needsProfile) return data
    if (!data.session || !data.user) throw Error('Missing session')
    setSession(data.session)
    const verified = await api.get('/auth/me')
    if (verified.data.user?.id !== data.user.id) {
      setSession(null)
      U(null)
      return { sessionFailed: true }
    }
    U(verified.data.user)
    return data
  }
  async function logout() {
    try {
      await api.post('/auth/logout', {})
      setSession(null)
      U(null)
      location.replace('/login')
    } catch (e) {
      if (e.response?.status === 401) {
        setSession(null)
        U(null)
        location.replace('/login')
        return
      }
      alert(messageOf(e))
    }
  }
  async function updateProfile(fields) {
    U((await api.put('/auth/profile', fields)).data.user)
  }
  return (
    <Auth.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        error,
        retry: () => V((v) => v + 1),
        login: (f) => enter('login', f),
        register: (f) => enter('register', f),
        googleLogin: (f) => enter('google', f),
        logout,
        updateProfile,
      }}
    >
      {children}
    </Auth.Provider>
  )
}
