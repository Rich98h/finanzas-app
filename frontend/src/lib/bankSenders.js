import { supabase } from './supabase'
import { api } from './api'

export async function fetchBankSenders() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Sesión no encontrada')
  const { data, error } = await supabase
    .from('user_bank_senders')
    .select('sender_email, label')
    .eq('user_id', session.user.id)
    .eq('active', true)
    .order('label')
  if (error) throw error
  return data || []
}

export const agregarBankSender = ({ email, label }) =>
  api('/bank-senders', { method: 'POST', body: { sender_email: email, label } })

export const quitarBankSender = (email) =>
  api(`/bank-senders/${encodeURIComponent(email)}`, { method: 'DELETE' })

export const buscarBankSenders = async () =>
  (await api('/scan-bank-senders')).sugerencias
