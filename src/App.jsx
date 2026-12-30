import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import Encabezado from './components/Encabezado';
import Portada from './components/Portada';
import Caracteristicas from './components/Caracteristicas';
import Sobre from './components/Sobre';
import Testimonios from './components/Testimonios';
import LlamadaAccion from './components/LlamadaAccion';
import Politicas from './components/Politicas';
import PoliticasReembolsos from './components/PoliticasReembolsos';
import QuienesSomos from './components/QuienesSomos';
import TerminosCondiciones from './components/TerminosCondiciones';
import Restaurantes from './components/Restaurantes';
import Contacto from './components/Contacto';
import Cobertura from './components/Cobertura';
import PiePagina from './components/PiePagina';
import AvisoLegal from './components/AvisoLegal';
import PanelMaster from './components/PanelMaster';
import MasterDashboardLayout from './components/master/MasterDashboardLayout';
import AdminCommerce from './components/master/AdminCommerce';
import AdminCreateEmployee from './components/AdminCreateEmployee';
import AdminApproveRestaurants from './components/AdminApproveRestaurants';
import AdminApproveDrivers from './components/AdminApproveDrivers';
import AdminApprovePosts from './components/AdminApprovePosts';
import AdminFinances from './components/AdminFinances';
import AdminBonusHistory from './components/AdminBonusHistory';
import EmployeeDashboard from './components/EmployeeDashboard';
import EmployeeDashboardLayout from './components/employee/EmployeeDashboardLayout';
import EmployeeSupport from './components/employee/EmployeeSupport';
import EmployeeReports from './components/employee/EmployeeReports';
import RestaurantDashboard from './components/RestaurantDashboard';
import ProtectedRoute from './components/ProtectedRoute';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';

function HomePage() {
  return (
    <>
      <Portada />
      <Caracteristicas />
      <Sobre />
      <Testimonios />
      <LlamadaAccion />
    </>
  );
}

function MainLayout() {
  const location = useLocation();
  const { theme } = useTheme();
  const isMasterRoute = location.pathname.startsWith('/master');
  const isMasterPath = isMasterRoute || location.pathname.startsWith('/empleado') || location.pathname.startsWith('/restaurante/gestion');

  useEffect(() => {
    const appliedTheme = isMasterRoute ? theme : 'dark';
    document.documentElement.setAttribute('data-theme', appliedTheme);
    document.documentElement.style.colorScheme = appliedTheme;
  }, [isMasterRoute, theme]);

  return (
    <div className="app-shell">
      {!isMasterPath && <Encabezado />}
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />

          {/* Rutas administrativas protegidas */}
          <Route path="/master" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <PanelMaster />
            </ProtectedRoute>
          } />
          <Route path="/master/nuevo-empleado" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/nuevo-empleado" embeddedSubpage>
                <AdminCreateEmployee />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/restaurantes" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/restaurantes" embeddedSubpage>
                <AdminApproveRestaurants />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/conductores" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/conductores" embeddedSubpage>
                <AdminApproveDrivers />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/publicaciones" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/publicaciones" embeddedSubpage>
                <AdminApprovePosts />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/finanzas" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/finanzas" embeddedSubpage>
                <AdminFinances />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/bonos" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/bonos" embeddedSubpage>
                <AdminBonusHistory />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/master/comercio" element={
            <ProtectedRoute allowedRoles={['master', 'admin']}>
              <MasterDashboardLayout activeSection="/master/comercio">
                <AdminCommerce />
              </MasterDashboardLayout>
            </ProtectedRoute>
          } />

          {/* Rutas de empleado protegidas */}
          <Route path="/empleado" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboard />
            </ProtectedRoute>
          } />
          <Route path="/empleado/publicaciones" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboardLayout activeSection="/empleado/publicaciones" embeddedSubpage>
                <AdminApprovePosts />
              </EmployeeDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/empleado/soporte" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboardLayout activeSection="/empleado/soporte">
                <EmployeeSupport />
              </EmployeeDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/empleado/reportes" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboardLayout activeSection="/empleado/reportes">
                <EmployeeReports />
              </EmployeeDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/empleado/finanzas" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboardLayout activeSection="/empleado/finanzas" embeddedSubpage>
                <AdminFinances />
              </EmployeeDashboardLayout>
            </ProtectedRoute>
          } />
          <Route path="/empleado/bonos" element={
            <ProtectedRoute allowedRoles={['employee', 'master', 'admin']}>
              <EmployeeDashboardLayout activeSection="/empleado/bonos" embeddedSubpage>
                <AdminBonusHistory />
              </EmployeeDashboardLayout>
            </ProtectedRoute>
          } />

          {/* Ruta de gestión de restaurantes protegida */}
          <Route path="/restaurante/gestion" element={
            <ProtectedRoute allowedRoles={['restaurant', 'master', 'admin']}>
              <RestaurantDashboard />
            </ProtectedRoute>
          } />
          <Route path="/quienes-somos" element={<QuienesSomos />} />
          <Route path="/terminos-condiciones" element={<TerminosCondiciones />} />
          <Route path="/politicas-tratamientos-datos" element={<Politicas />} />
          <Route path="/politicas-tratamiento-datos" element={<Politicas />} />
          <Route path="/politica-de-privacidad" element={<Politicas />} />
          <Route path="/politica-privacidad" element={<Politicas />} />
          <Route path="/privacy-policy" element={<Politicas />} />
          <Route path="/politicas-tratamiento-de-datos" element={<Politicas />} />
          <Route path="/politicas-reembolsos" element={<PoliticasReembolsos />} />
          <Route path="/aviso-legal" element={<AvisoLegal />} />
          <Route path="/restaurantes" element={<Restaurantes />} />
          <Route path="/cobertura" element={<Cobertura />} />
          <Route path="/contacto" element={<Contacto />} />
          <Route path="/eliminacion-cuenta" element={<Contacto defaultMotivo="eliminacion" />} />
          <Route path="/caracteristicas" element={<Caracteristicas />} />
          <Route path="/sobre" element={<Sobre />} />
          <Route path="/testimonios" element={<Testimonios />} />
          {/*<Route path="/llamada-accion" element={<LlamadaAccion />} /> */}
          <Route path="*" element={<HomePage />} />
        </Routes>
      </main>
      {!isMasterPath && <PiePagina />}
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <MainLayout />
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;

