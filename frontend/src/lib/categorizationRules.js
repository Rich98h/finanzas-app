import { supabase } from './supabase'

export async function fetchReglas() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data, error } = await supabase
    .from('user_categorization_rules')
    .select('id, pattern, categoria, active')
    .eq('user_id', user.id)
    .eq('active', true)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function agregarRegla(pattern, categoria) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sesión no encontrada')
  const { error } = await supabase
    .from('user_categorization_rules')
    .insert({ user_id: user.id, pattern: pattern.trim(), categoria })
  if (error) throw error
}

export async function eliminarRegla(id) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sesión no encontrada')
  const { error } = await supabase
    .from('user_categorization_rules')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) throw error
}
