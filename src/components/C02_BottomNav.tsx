import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

export type NavTab = 'home' | 'sale' | 'stock' | 'ledger' | 'reports';

interface BottomNavProps {
  active: NavTab;
}

const NAV_ITEMS: { key: NavTab; label: string; icon: IconName; route: string | null }[] = [
  { key: 'home', label: 'Home', icon: 'home', route: '/dashboard' },
  { key: 'sale', label: 'Sale', icon: 'sale', route: '/sales' },
  { key: 'stock', label: 'Stock', icon: 'stock', route: '/stock' },
  { key: 'ledger', label: 'Ledger', icon: 'ledger', route: '/ledger' },
  { key: 'reports', label: 'Reports', icon: 'reports', route: '/reports' },
];

export function C02_BottomNav({ active }: BottomNavProps) {
  const navigate = useNavigate();

  const handleNav = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.route) {
      navigate(item.route);
    }
  };

  return (
    <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] h-[68px] bg-surface border-t border-border-subtle px-2 flex items-center justify-around z-30">
      {NAV_ITEMS.map((item) => {
        const isActive = item.key === active;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => handleNav(item)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center min-w-[64px] min-h-[48px] px-2 rounded-xl transition-colors ${
              isActive ? 'bg-soft text-primary font-semibold' : 'text-muted font-medium'
            }`}
          >
            <Icon
              name={item.icon}
              size={20}
              className={`mb-1 ${isActive ? 'text-primary' : 'text-muted'}`}
            />
            <span className="text-[11px] leading-none">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
