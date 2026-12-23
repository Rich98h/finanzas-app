import { useQuery } from '@tanstack/react-query'
import { fetchEstadoGmail } from '../lib/gmail'

export function useGmail() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['gmail'],
    queryFn: fetchEstadoGmail,
    // En iPhone la conexión puede terminar en otra ventana: al volver a la
    // app hay que consultar de nuevo.
    refetchOnWindowFocus: true,
  })
  return { gmail: data, isLoading, isError, refetch }
}
