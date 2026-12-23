import { useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import BottomNav from './components/BottomNav'
import ToastContainer from './components/Toast'
import RequireAuth from './components/RequireAuth'
import RequireUnlocked from './components/RequireUnlocked'
import Dashboard from './pages/Dashboard'
import Transacciones from './pages/Transacciones'
import Categorias from './pages/Categorias'
import Settings from './pages/Settings'
import Onboarding from './pages/Onboarding'
import Login from './pages/Login'
import Signup from './pages/Signup'
import RecoverAccount from './pages/RecoverAccount'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      refetchOnWindowFocus: false,
    }
  }
})

export default function App() {
  // Aplicar tema al iniciar
  useEffect(() => {
    const stored = localStorage.getItem('theme')
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    const isDark = stored ? stored === 'dark' : prefersDark
    document.documentElement.classList.toggle('dark', isDark)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <div className="max-w-md mx-auto relative min-h-screen">
        <Routes>
          {/* Public routes */}
          <Route path="/login"   element={<Login />} />
          <Route path="/signup"  element={<Signup />} />
          <Route path="/recover" element={<RecoverAccount />} />

          {/* Protected routes — require Supabase session AND in-memory key */}
          <Route path="/" element={
            <RequireAuth><RequireUnlocked><Dashboard /></RequireUnlocked></RequireAuth>
          } />
          <Route path="/transacciones" element={
            <RequireAuth><RequireUnlocked><Transacciones /></RequireUnlocked></RequireAuth>
          } />
          <Route path="/categorias" element={
            <RequireAuth><RequireUnlocked><Categorias /></RequireUnlocked></RequireAuth>
          } />
          <Route path="/settings" element={
            <RequireAuth><RequireUnlocked><Settings /></RequireUnlocked></RequireAuth>
          } />
          {/* Acá vuelve Google después de autorizar Gmail */}
          <Route path="/onboarding" element={
            <RequireAuth><RequireUnlocked><Onboarding /></RequireUnlocked></RequireAuth>
          } />
        </Routes>
        <BottomNav />
        <ToastContainer />
      </div>
    </QueryClientProvider>
  )
}
