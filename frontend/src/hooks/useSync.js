import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ejecutarSync, cifrarNuevas } from '../lib/sync'
import { getMasterKey } from '../crypto/keys'

export function useSync({ onSuccess, onError } = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (periodo) => {
      const resultado = await ejecutarSync(periodo)
      // Cifrar ANTES de refrescar: las vistas solo leen las columnas cifradas,
      // y una fila sin cifrar aparecería sin monto.
      await cifrarNuevas(getMasterKey())
      return resultado
    },
    onSuccess: (resultado) => {
      localStorage.setItem('ultima_sync', new Date().toISOString())
      onSuccess?.(resultado)
    },
    onError,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      qc.invalidateQueries({ queryKey: ['gmail'] })
      qc.invalidateQueries({ queryKey: ['bank-senders'] })
    },
  })
}
