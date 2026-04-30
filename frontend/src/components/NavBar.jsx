import { Link, useLocation } from 'react-router-dom'
import JessiLogo from './JessiLogo'

const NAV = [
  { label: 'Feed',         path: '/feed' },
  { label: 'Applications', path: '/applications' },
  { label: 'Chat',         path: '/chat' },
  { label: 'Settings',     path: '/settings' },
]

export default function NavBar() {
  const { pathname } = useLocation()
  return (
    <nav className="bg-white border-b border-pink-100 shadow-sm sticky top-0 z-10">
      <div className="max-w-5xl mx-auto px-4 flex items-center gap-1 h-14">
        <Link to="/feed" className="flex items-center gap-1.5 mr-4">
          <JessiLogo size={34} />
          <span className="text-pink-500 font-bold text-lg tracking-tight">Jessi</span>
        </Link>
        {NAV.map((item) => {
          const active = pathname.startsWith(item.path)
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                active
                  ? 'bg-pink-100 text-pink-600'
                  : 'text-gray-500 hover:text-pink-500 hover:bg-pink-50'
              }`}
            >
              {item.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
