import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './auth/AuthContext.jsx'
import BottomNav from './components/BottomNav'
import ToastContainer from './components/Toast'
import Dashboard from './pages/Dashboard'
import Transacciones from './pages/Transacciones'
import Categorias from './pages/Categorias'
import Signup from './pages/Signup'
import Login from './pages/Login'
import Unlock from './pages/Unlock'
import RecoverAccount from './pages/RecoverAccount'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
      <div className="text-gray-500 dark:text-gray-400">Cargando...</div>
    </div>
  )
}

function ProtectedShell() {
  const { status } = useAuth()
  if (status === 'loading') return <LoadingScreen />
  if (status === 'signed-out') return <Navigate to="/login" replace />
  if (status === 'locked') return <Navigate to="/unlock" replace />

  return (
    <div className="max-w-md mx-auto relative min-h-screen">
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/transacciones" element={<Transacciones />} />
        <Route path="/categorias" element={<Categorias />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
      <ToastContainer />
    </div>
  )
}

function PublicOnly({ children }) {
  const { status } = useAuth()
  if (status === 'loading') return <LoadingScreen />
  if (status === 'unlocked') return <Navigate to="/" replace />
  return children
}

function RequireSession({ children }) {
  const { status } = useAuth()
  if (status === 'loading') return <LoadingScreen />
  if (status === 'signed-out') return <Navigate to="/login" replace />
  if (status === 'unlocked') return <Navigate to="/" replace />
  return children
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><Signup /></PublicOnly>} />
      <Route path="/recover" element={<RecoverAccount />} />
      <Route path="/unlock" element={<RequireSession><Unlock /></RequireSession>} />
      <Route path="/*" element={<ProtectedShell />} />
    </Routes>
  )
}

export default function App() {
  useEffect(() => {
    const stored = localStorage.getItem('theme')
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    const isDark = stored ? stored === 'dark' : prefersDark
    document.documentElement.classList.toggle('dark', isDark)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </QueryClientProvider>
  )
}
