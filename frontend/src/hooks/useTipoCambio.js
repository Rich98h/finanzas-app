import { useQuery } from '@tanstack/react-query'
import { getTipoCambio, TC_RESPALDO } from '../lib/supabase'

// Una sola query compartida: todas las pantallas convierten con el mismo valor.
export function useTipoCambio() {
  const { data = TC_RESPALDO } = useQuery({
    queryKey: ['tipoCambio'],
    queryFn: getTipoCambio,
    staleTime: 1000 * 60 * 60,
  })
  return data
}
