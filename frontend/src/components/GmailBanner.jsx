import { Link } from 'react-router-dom'
import { Mail, ChevronRight } from 'lucide-react'
import { useGmail } from '../hooks/useGmail'

// Aviso en Inicio cuando no hay una conexión de Gmail que sirva.
export default function GmailBanner() {
  const { gmail } = useGmail()
  if (!gmail || gmail.conectado) return null

  return (
    <Link to="/onboarding" className="card p-4 flex items-center gap-3 active:opacity-70 transition-opacity">
      <div className="w-9 h-9 rounded-[10px] bg-ios-orange/15 flex items-center justify-center flex-shrink-0">
        <Mail size={18} className="text-ios-orange" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-subhead font-semibold text-black dark:text-white">
          {gmail.inactivo ? 'Reconectá tu Gmail' : 'Conectá tu Gmail'}
        </p>
        <p className="text-caption1 text-ios-gray">
          {gmail.inactivo
            ? 'La conexión venció o fue desconectada'
            : 'Para importar tus gastos automáticamente'}
        </p>
      </div>
      <ChevronRight size={16} className="text-ios-gray3 flex-shrink-0" />
    </Link>
  )
}
