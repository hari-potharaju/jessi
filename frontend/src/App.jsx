import { Routes, Route, Navigate } from 'react-router-dom'
import NavBar from './components/NavBar'
import Feed from './pages/Feed'
import Settings from './pages/Settings'
import JessiChat from './pages/Jessi'
import Applications from './pages/Applications'

export default function App() {
  return (
    <div className="min-h-screen bg-pink-50">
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
