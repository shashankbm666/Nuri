import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Discard only legacy clinical cache entries left by earlier builds.
try {
  localStorage.removeItem('nuri_mock_user')
  localStorage.removeItem('nuri_mock_auth')
  for (const key of Object.keys(localStorage)) {
    if (/^nuri_patient_(profile|triage|vitals)_/.test(key)) localStorage.removeItem(key)
  }
} catch { /* Private browsing may disable storage. */ }

try {
  sessionStorage.removeItem('nuri_doctor_session')
  sessionStorage.removeItem('nuri_doctor_token')
} catch { /* The new session uses only an HttpOnly cookie. */ }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
