import { useEffect } from 'react'
import { Navigate } from 'react-router-dom'
import { isUnlocked, getMasterKey } from '../crypto/keys.js'
import { encryptPendingRows } from '../lib/supabase.js'

export default function RequireUnlocked({ children }) {
  useEffect(() => {
    encryptPendingRows(getMasterKey()).catch(console.error)
  }, [])

  if (!isUnlocked()) return <Navigate to="/login" state={{ motivo: 'sesion_expirada' }} replace />
  return children
}
