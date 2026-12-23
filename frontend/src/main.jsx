import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'

// Versiones anteriores del service worker guardaban respuestas de Supabase.
// Quitar la regla no borra lo ya guardado en cada teléfono.
window.caches?.delete('supabase-cache').catch(() => {})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
