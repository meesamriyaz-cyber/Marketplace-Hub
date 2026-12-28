import { Suspense, lazy, useEffect, useState } from 'react';
import { Route, Switch, useLocation } from 'wouter';
import Navbar from '@/components/layout/Navbar';
import NotFound from '@/components/layout/NotFound';
import ProtectedRoute from '@/components/layout/ProtectedRoute';
import AdminRoute from '@/components/layout/AdminRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import HomePage from '@/pages/HomePage';
import Login from '@/pages/login';
import Register from '@/pages/register';
import { useAuth } from '@/contexts/AuthContext';

const DemoApp = lazy(() => import('@/pages/DemoApp'));
const Orders = lazy(() => import('@/pages/orders'));
const LegalPage = lazy(() => import('@/pages/LegalPage'));
const AdminDashboard = lazy(() => import('@/pages/AdminDashboard'));
const AdminProducts = lazy(() => import('@/pages/AdminProducts'));
const AdminCategories = lazy(() => import('@/pages/AdminCategories'));
const AdminUsers = lazy(() => import('@/pages/AdminUsers'));
const AdminLicenses = lazy(() => import('@/pages/AdminLicenses'));
const AdminSales = lazy(() => import('@/pages/AdminSales'));
const AdminReports = lazy(() => import('@/pages/AdminReports'));
const AdminOrders = lazy(() => import('@/pages/AdminOrders'));

function PageSpinner() {
  return <div className="flex min-h-[60vh] items-center justify-center bg-background"><div className="size-8 animate-spin rounded-full border-2 border-[#ee9d83] border-t-transparent" /></div>;
}

function AdminPage({ children }) { return <AdminRoute><AdminLayout>{children}</AdminLayout></AdminRoute>; }

export default function App() {
  const { loading } = useAuth();
  const [location] = useLocation();
  const [theme, setTheme] = useState(() => typeof window !== 'undefined' ? localStorage.getItem('theme') || 'dark' : 'dark');
  useEffect(() => { const root = document.documentElement; root.classList.toggle('light', theme === 'light'); root.classList.toggle('dark', theme !== 'light'); localStorage.setItem('theme', theme); }, [theme]);
  if (loading) return <div className="flex min-h-screen items-center justify-center bg-background"><div className="size-8 animate-spin rounded-full border-2 border-[#ee9d83] border-t-transparent" /></div>;
  const isAdminRoute = location === '/admin' || location.startsWith('/admin/');
  const application = <main><Suspense fallback={<PageSpinner />}><Switch><Route path="/" component={HomePage} /><Route path="/demo-app" component={() => <ProtectedRoute><DemoApp /></ProtectedRoute>} /><Route path="/orders" component={() => <ProtectedRoute><Orders /></ProtectedRoute>} /><Route path="/privacy" component={() => <LegalPage type="privacy" />} /><Route path="/terms" component={() => <LegalPage type="terms" />} /><Route path="/refunds" component={() => <LegalPage type="refunds" />} /><Route path="/delivery" component={() => <LegalPage type="delivery" />} /><Route path="/admin" component={() => <AdminPage><AdminDashboard /></AdminPage>} /><Route path="/admin/products" component={() => <AdminPage><AdminProducts /></AdminPage>} /><Route path="/admin/categories" component={() => <AdminPage><AdminCategories /></AdminPage>} /><Route path="/admin/users" component={() => <AdminPage><AdminUsers /></AdminPage>} /><Route path="/admin/licenses" component={() => <AdminPage><AdminLicenses /></AdminPage>} /><Route path="/admin/sales" component={() => <AdminPage><AdminSales /></AdminPage>} /><Route path="/admin/reports" component={() => <AdminPage><AdminReports /></AdminPage>} /><Route path="/admin/orders" component={() => <AdminPage><AdminOrders /></AdminPage>} /><Route path="/login" component={Login} /><Route path="/register" component={Register} /><Route component={NotFound} /></Switch></Suspense></main>;
  return <div className="market-shell"><div className="grain" />{!isAdminRoute && <Navbar theme={theme} onToggleTheme={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} />}{application}</div>;
}
