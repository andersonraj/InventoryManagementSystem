import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import { AuthProvider, useAuth } from './lib/auth';
import { RealtimeProvider } from './lib/realtime';
import LoginPage from './pages/LoginPage';
import ScanPage from './pages/ScanPage';
import SearchPage from './pages/SearchPage';
import IncidentsPage from './pages/IncidentsPage';
import ProductPage from './pages/ProductPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminProductsPage from './pages/admin/AdminProductsPage';
import AdminIncidentsPage from './pages/admin/AdminIncidentsPage';
import AdminAuditPage from './pages/admin/AdminAuditPage';
import AdminBackupsPage from './pages/admin/AdminBackupsPage';

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="page">Loading session...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function RequireAdmin({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/scan" replace />;
  return children;
}

function RoleRedirect() {
  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <RealtimeProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<RoleRedirect />} />
            <Route path="scan" element={<ScanPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="incidents" element={<IncidentsPage />} />
            <Route path="product/:id" element={<ProductPage />} />
            <Route
              path="admin"
              element={
                <RequireAdmin>
                  <AdminDashboardPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/categories"
              element={
                <RequireAdmin>
                  <AdminCategoriesPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/users"
              element={
                <RequireAdmin>
                  <AdminUsersPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/products"
              element={
                <RequireAdmin>
                  <AdminProductsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/incidents"
              element={
                <RequireAdmin>
                  <AdminIncidentsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/audit"
              element={
                <RequireAdmin>
                  <AdminAuditPage />
                </RequireAdmin>
              }
            />
            <Route
              path="admin/backups"
              element={
                <RequireAdmin>
                  <AdminBackupsPage />
                </RequireAdmin>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </RealtimeProvider>
    </AuthProvider>
  );
}
