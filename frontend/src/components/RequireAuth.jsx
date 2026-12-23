import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { getSession } from '../lib/auth.js'

// Blocks unauthenticated users. Shows nothing while the session check loads
// to avoid flashing the login page on refresh.
export default function RequireAuth({ children }) {
  const location = useLocation()
  const [state, setState] = useState('loading') // 'loading' | 'ok' | 'redirect'

  useEffect(() => {
    getSession().then(session => setState(session ? 'ok' : 'redirect'))
  }, [])

  if (state === 'loading') return null
  if (state === 'redirect') return <Navigate to="/login" state={{ from: location }} replace />
  return children
}
