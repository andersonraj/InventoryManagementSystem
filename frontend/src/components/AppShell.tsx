import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useServerStatus } from '../lib/useServerStatus';

const staffLinks = [
  { to: '/scan', label: 'Scan' },
  { to: '/search', label: 'Search' },
  { to: '/incidents', label: 'Incidents' }
];

const adminLinks = [
  { to: '/admin', label: 'Dashboard' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/products', label: 'Products' },
  { to: '/admin/incidents', label: 'Incidents' },
  { to: '/admin/audit', label: 'Audit' },
  { to: '/admin/backups', label: 'Backups' }
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const online = useServerStatus();
  const links = user?.role === 'ADMIN' ? adminLinks : staffLinks;

  return (
    <div className="app-shell">
      {!online && (
        <div className="offline-banner">
          Server offline. Check the hub connection on the local Wi-Fi.
        </div>
      )}
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" />
          <div>
            <div className="brand-title">Inventory Hub</div>
            <div className="brand-subtitle">Local Wi-Fi mode</div>
          </div>
        </div>
        <div className="header-user">
          <div>
            <div className="header-name">{user?.username}</div>
            <div className="header-role">{user?.role}</div>
          </div>
          <button className="button ghost" onClick={logout} type="button">
            Log out
          </button>
        </div>
      </header>
      <div className="shell-body">
        <nav className="side-nav">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <main className="app-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
