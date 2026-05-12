// Hook que dispara la sincronización client-side y expone estado para la UI.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sincronizar, sincronizarThrottled } from '../sync/index.js'
import { requestAccessToken } from '../lib/gmail.js'
import { useAuth } from '../auth/AuthContext.jsx'

const LAST_SYNC_KEY = 'ultima_sync'

export function useSync({ autoOnMount = true } = {}) {
  const { user, dataKey } = useAuth()
  const userId = user?.id
  const qc = useQueryClient()

  const [estado, setEstado] = useState('idle') // 'idle' | 'syncing' | 'done' | 'error'
  const [ultimaSync, setUltimaSync] = useState(() => {
    const v = localStorage.getItem(LAST_SYNC_KEY)
    return v ? new Date(v) : null
  })
  const [errorMsg, setErrorMsg] = useState('')
  const ranOnMount = useRef(false)

  const ejecutar = useCallback(async ({ interactive = false } = {}) => {
    if (!userId || !dataKey) return
    setEstado('syncing')
    setErrorMsg('')
    try {
      // Para gestos del usuario podemos forzar prompt OAuth si hace falta.
      if (interactive) {
        await requestAccessToken({ prompt: '' }).catch(() =>
          requestAccessToken({ prompt: 'consent' })
        )
      }
      const result = interactive
        ? await sincronizar({ userId, dataKey })
        : await sincronizarThrottled({ userId, dataKey })

      if (result?.skipped) {
        setEstado('idle')
        return
      }
      const now = new Date()
      localStorage.setItem(LAST_SYNC_KEY, now.toISOString())
      setUltimaSync(now)
      setEstado('done')
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
      qc.invalidateQueries({ queryKey: ['bancos'] })
      setTimeout(() => setEstado('idle'), 3000)
    } catch (e) {
      console.error('sync', e)
      setErrorMsg(e.message || 'Error al sincronizar')
      setEstado('error')
      setTimeout(() => setEstado('idle'), 4000)
    }
  }, [userId, dataKey, qc])

  // Auto-sync al montar (cuando dataKey ya está disponible).
  useEffect(() => {
    if (!autoOnMount) return
    if (ranOnMount.current) return
    if (!userId || !dataKey) return
    ranOnMount.current = true
    // Pequeño delay para no competir con la primera render.
    const t = setTimeout(() => ejecutar({ interactive: false }), 500)
    return () => clearTimeout(t)
  }, [autoOnMount, userId, dataKey, ejecutar])

  return {
    estado,
    ultimaSync,
    errorMsg,
    sincronizar: () => ejecutar({ interactive: true }),
  }
}
