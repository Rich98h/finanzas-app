import { CheckCircle, XCircle } from 'lucide-react'
import { useToastState } from '../hooks/useToast'

export default function ToastContainer() {
  const toasts = useToastState()

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2
                    w-[calc(100%-32px)] max-w-sm pointer-events-none">
      {toasts.map(t => (
        <Toast key={t.id} message={t.message} type={t.type} />
      ))}
    </div>
  )
}

function Toast({ message, type }) {
  return (
    <div
      className="flex items-center gap-2.5 px-4 py-3.5 rounded-card animate-slide-up
                 text-subhead font-semibold text-white"
      style={{
        backgroundColor: type === 'error' ? '#FF3B30' : '#1C1C1E',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.25)',
      }}
    >
      {type === 'error'
        ? <XCircle size={18} className="flex-shrink-0" />
        : <CheckCircle size={18} className="text-ios-green flex-shrink-0" />}
      {message}
    </div>
  )
}
