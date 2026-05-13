import { Navigate } from 'react-router-dom'
import { isUnlocked } from '../crypto/keys.js'

// Blocks users whose master key is not in memory (e.g. after a page refresh).
// They have a valid Supabase session but need to log in again to restore the key.
export default function RequireUnlocked({ children }) {
  if (!isUnlocked()) return <Navigate to="/login" state={{ motivo: 'sesion_expirada' }} replace />
  return children
}
