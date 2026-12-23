import { NavLink } from 'react-router-dom'
import { LayoutGrid, List, Tag, Settings } from 'lucide-react'

const tabs = [
  { to: '/', icon: LayoutGrid, label: 'Inicio' },
  { to: '/transacciones', icon: List, label: 'Movimientos' },
  { to: '/categorias', icon: Tag, label: 'Categorías' },
  { to: '/settings', icon: Settings, label: 'Ajustes' },
]

export default function BottomNav() {
  return (
    <nav
      className="bottom-nav fixed bottom-0 left-0 right-0 z-40
                 bg-white/80 dark:bg-black/80
                 border-t border-ios-gray5 dark:border-surface-card-dark"
      style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
    >
      <div className="flex justify-around items-center pt-2 max-w-md mx-auto">
        {tabs.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-[3px] px-3 py-1 transition-all duration-150
               ${isActive ? 'text-ios-blue' : 'text-ios-gray'}`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  size={24}
                  strokeWidth={isActive ? 2.2 : 1.6}
                  className="transition-all duration-150"
                />
                <span
                  className="text-[10px] font-medium leading-tight"
                  style={{ letterSpacing: '-0.01em' }}
                >
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
