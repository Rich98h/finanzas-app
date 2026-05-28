import { useQuery } from '@tanstack/react-query'
import { fetchAllTransacciones } from '../lib/supabase'
import { getMasterKey, isUnlocked } from '../crypto/keys'

// Query única de transacciones (descifradas). Todas las vistas derivan de acá.
export function useAllTransacciones() {
  const { data: transacciones = [], isLoading, refetch } = useQuery({
    queryKey: ['transacciones', isUnlocked()],
    queryFn: () => fetchAllTransacciones(getMasterKey()),
    staleTime: 1000 * 60 * 2,
  })
  return { transacciones, isLoading, refetch }
}
