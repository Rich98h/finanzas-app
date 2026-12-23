import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { isUnlocked, getMasterKey } from '../crypto/keys.js'
import { encryptPendingRows } from '../lib/supabase.js'

export default function RequireUnlocked({ children }) {
  const location = useLocation()
  const key = getMasterKey()

  useEffect(() => {
    if (!key) return
    encryptPendingRows(key).catch(console.error)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!isUnlocked()) {
    return <Navigate to="/login" state={{ motivo: 'sesion_expirada', from: location }} replace />
  }
  return children
}
