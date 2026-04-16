import { useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import BottomNav from './components/BottomNav'
import ToastContainer from './components/Toast'
import Dashboard from './pages/Dashboard'
import Transacciones from './pages/Transacciones'
import Categorias from './pages/Categorias'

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
          <Route path="/" element={<Dashboard />} />
          <Route path="/transacciones" element={<Transacciones />} />
          <Route path="/categorias" element={<Categorias />} />
        </Routes>
        <BottomNav />
        <ToastContainer />
      </div>
    </QueryClientProvider>
  )
}
