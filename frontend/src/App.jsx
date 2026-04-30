import { Routes, Route, Navigate } from 'react-router-dom'
import NavBar from './components/NavBar'
import Feed from './pages/Feed'
import Settings from './pages/Settings'
import JessiChat from './pages/Jessi'
import Applications from './pages/Applications'

export default function App() {
  return (
    <div className="min-h-screen bg-pink-50">
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center text-sm text-amber-800">
        <span className="font-semibold">Demo mode</span> — This is a live portfolio project built by{' '}
        <a
          href="https://www.linkedin.com/in/haripotharaju"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold hover:text-amber-900"
        >
          Hari Potharaju
        </a>
        . Data shown is real and personalized to my own job search.
      </div>
      <NavBar />
      <main className="max-w-5xl mx-auto px-4 py-6">
        <Routes>
          <Route path="/"              element={<Navigate to="/feed" replace />} />
          <Route path="/feed"          element={<Feed />} />
          <Route path="/applications"  element={<Applications />} />
          <Route path="/chat"          element={<JessiChat />} />
          <Route path="/settings"      element={<Settings />} />
        </Routes>
      </main>
    </div>
  )
}
