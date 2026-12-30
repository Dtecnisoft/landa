import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import logo from '../../assets/images/logo.png';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/ToastContext';
import LogoutConfirmModal from '../LogoutConfirmModal';
import ThemeToggleButton from '../ThemeToggleButton';
import '../../styles/master-dashboard.css';

const SECTION_META = {
  general: { title: 'Resumen Ejecutivo', group: 'Principal' },
  users_directory: { title: 'Directorio de Usuarios', group: 'Principal' },
  restaurants: { title: 'Pedidos de Restaurantes', group: 'Operaciones' },
  drivers: { title: 'Conductores y GPS en Vivo', group: 'Operaciones' },
  users: { title: 'Historial de Viajes', group: 'Operaciones' },
  public_chat: { title: 'Moderación de Chat Público', group: 'Aprobaciones' },
  employees: { title: 'Accesos de Empleados', group: 'Finanzas y Equipo' },
  broadcast: { title: 'Difusión Push Masiva', group: 'Comunicación' },
  '/master/conductores': { title: 'Aprobar Conductores', group: 'Aprobaciones' },
  '/master/restaurantes': { title: 'Aprobar Restaurantes', group: 'Aprobaciones' },
  '/master/publicaciones': { title: 'Aprobar Publicaciones', group: 'Aprobaciones' },
  '/master/finanzas': { title: 'Finanzas Globales', group: 'Finanzas y Equipo' },
  '/master/bonos': { title: 'Historial de Bonos', group: 'Finanzas y Equipo' },
  '/master/comercio': { title: 'Comercio Landa', group: 'Operaciones' },
  '/master/nuevo-empleado': { title: 'Registrar Nuevo Empleado', group: 'Finanzas y Equipo' }
};

function MasterDashboardLayout({
  activeSection,
  onSelectTab,
  counts: externalCounts,
  lastUpdated,
  onRefresh,
  isRefreshing = false,
  onOpenMasterPassword,
  onQuickSearch,
  embeddedSubpage = false,
  children
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('landa_master_sidebar_collapsed') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [quickSearchValue, setQuickSearchValue] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [internalCounts, setInternalCounts] = useState({
    users: 0,
    orders: 0,
    rides: 0,
    employees: 0,
    pendingDrivers: 0,
    pendingRestaurants: 0,
    pendingPosts: 0,
    toxicChat: 0,
    publicMessages: 0
  });
  const [commercePendingCount, setCommercePendingCount] = useState(0);

  const pendingRef = useRef(null);
  const quickActionsRef = useRef(null);

  const counts = externalCounts || internalCounts;

  useEffect(() => {
    try {
      const saved = localStorage.getItem('landa_user');
      if (saved) setCurrentUser(JSON.parse(saved));
    } catch (_) {}
  }, []);

  // Load lightweight pending counts for Commerce Landa across all Master views
  useEffect(() => {
    let active = true;
    const fetchCommercePending = async () => {
      try {
        const [payoutsRes, prodRevRes, repRes] = await Promise.all([
          supabase.from('commerce_payout_requests').select('id', { count: 'exact', head: true }).in('status', ['pending', 'processing']),
          supabase.from('commerce_products').select('id', { count: 'exact', head: true }).eq('status', 'pending_review'),
          supabase.from('commerce_product_reports').select('id', { count: 'exact', head: true }).eq('status', 'open')
        ]);
        if (!active) return;
        const total = (payoutsRes.count || 0) + (prodRevRes.count || 0) + (repRes.count || 0);
        setCommercePendingCount(total);
      } catch (_) {}
    };
    fetchCommercePending();
    return () => {
      active = false;
    };
  }, [location.pathname]);

  // Load lightweight pending counts when used on standalone /master/* subpages
  useEffect(() => {
    if (externalCounts) return;
    let active = true;
    const fetchSidebarCounts = async () => {
      try {
        const [usersRes, pDriversRes, pRestRes, pPostsRes] = await Promise.all([
          supabase.from('users').select('id', { count: 'exact', head: true }),
          supabase.from('drivers').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
          supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'restaurant').eq('status', 'pending'),
          supabase.from('posts').select('id', { count: 'exact', head: true }).eq('status', 'pending')
        ]);
        if (!active) return;
        setInternalCounts((prev) => ({
          ...prev,
          users: usersRes.count || 0,
          pendingDrivers: pDriversRes.count || 0,
          pendingRestaurants: pRestRes.count || 0,
          pendingPosts: pPostsRes.count || 0
        }));
      } catch (_) {}
    };
    fetchSidebarCounts();
    return () => {
      active = false;
    };
  }, [externalCounts, location.pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (pendingRef.current && !pendingRef.current.contains(e.target)) {
        setPendingOpen(false);
      }
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target)) {
        setQuickActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('landa_master_sidebar_collapsed', String(next));
      } catch (_) {}
      return next;
    });
  };

  const currentKey = activeSection || location.pathname;
  const meta = SECTION_META[currentKey] || { title: 'Panel Master', group: 'LANDA Master' };

  const totalPendingAlerts =
    (counts.pendingDrivers || 0) +
    (counts.pendingRestaurants || 0) +
    (counts.pendingPosts || 0) +
    (counts.toxicChat || 0) +
    commercePendingCount;

  const handleNavClick = (item) => {
    setMobileOpen(false);
    setPendingOpen(false);
    setQuickActionsOpen(false);
    if (item.route) {
      navigate(item.route);
    } else if (item.tab) {
      if (onSelectTab) {
        onSelectTab(item.tab);
      } else {
        navigate(`/master?tab=${item.tab}`);
      }
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Error signing out', e);
    } finally {
      setLoggingOut(false);
      setLogoutModalOpen(false);
    }
    localStorage.removeItem('landa_user');
    showToast(
      '¡Sesión de Administrador Master cerrada de forma segura! Gracias por supervisar la plataforma Landa. ⭐',
      'info',
      '⭐ Cierre de Sesión Master'
    );
    navigate('/');
  };

  const handlePasswordClick = () => {
    setMobileOpen(false);
    if (onOpenMasterPassword) {
      onOpenMasterPassword();
    } else {
      navigate('/master?action=password');
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = quickSearchValue.trim();
    if (!q) return;
    if (onQuickSearch) {
      onQuickSearch(q);
    } else {
      navigate(`/master?tab=users_directory&q=${encodeURIComponent(q)}`);
    }
  };

  const navGroups = [
    {
      label: 'Principal',
      items: [
        {
          id: 'general',
          tab: 'general',
          label: 'Resumen Ejecutivo',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="9" rx="1.5" />
              <rect x="14" y="3" width="7" height="5" rx="1.5" />
              <rect x="14" y="12" width="7" height="9" rx="1.5" />
              <rect x="3" y="16" width="7" height="5" rx="1.5" />
            </svg>
          )
        },
        {
          id: 'users_directory',
          tab: 'users_directory',
          label: 'Directorio Usuarios',
          badge: counts.users > 0 ? counts.users : null,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          )
        }
      ]
    },
    {
      label: 'Operaciones',
      items: [
        {
          id: 'restaurants',
          tab: 'restaurants',
          label: 'Pedidos Restaurantes',
          badge: counts.orders > 0 ? counts.orders : null,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          )
        },
        {
          id: 'drivers',
          tab: 'drivers',
          label: 'Conductores & GPS',
          badge: 'LIVE',
          badgeType: 'live',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
            </svg>
          )
        },
        {
          id: 'users',
          tab: 'users',
          label: 'Viajes de Usuarios',
          badge: counts.rides > 0 ? counts.rides : null,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s-8-4.5-8-11.8A8 8 0 0 1 12 2a8 8 0 0 1 8 8.2c0 7.3-8 11.8-8 11.8z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          )
        },
        {
          id: '/master/comercio',
          route: '/master/comercio',
          label: 'Comercio Landa',
          badge: commercePendingCount > 0 ? commercePendingCount : 'APP',
          badgeType: commercePendingCount > 0 ? 'warning' : 'live',
          hasAlert: commercePendingCount > 0,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          )
        }
      ]
    },
    {
      label: 'Aprobaciones & Moderación',
      items: [
        {
          id: '/master/conductores',
          route: '/master/conductores',
          label: 'Aprobar Conductores',
          badge: counts.pendingDrivers > 0 ? counts.pendingDrivers : null,
          badgeType: counts.pendingDrivers > 0 ? 'warning' : null,
          hasAlert: counts.pendingDrivers > 0,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <polyline points="17 11 19 13 23 9" />
            </svg>
          )
        },
        {
          id: '/master/restaurantes',
          route: '/master/restaurantes',
          label: 'Aprobar Restaurantes',
          badge: counts.pendingRestaurants > 0 ? counts.pendingRestaurants : null,
          badgeType: counts.pendingRestaurants > 0 ? 'warning' : null,
          hasAlert: counts.pendingRestaurants > 0,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
              <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
              <line x1="6" y1="1" x2="6" y2="4" />
              <line x1="10" y1="1" x2="10" y2="4" />
              <line x1="14" y1="1" x2="14" y2="4" />
            </svg>
          )
        },
        {
          id: '/master/publicaciones',
          route: '/master/publicaciones',
          label: 'Aprobar Publicaciones',
          badge: counts.pendingPosts > 0 ? counts.pendingPosts : null,
          badgeType: counts.pendingPosts > 0 ? 'warning' : null,
          hasAlert: counts.pendingPosts > 0,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          )
        },
        {
          id: 'public_chat',
          tab: 'public_chat',
          label: 'Chat Público',
          badge: counts.toxicChat > 0 ? counts.toxicChat : (counts.publicMessages > 0 ? counts.publicMessages : null),
          badgeType: counts.toxicChat > 0 ? 'alert' : null,
          hasAlert: counts.toxicChat > 0,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          )
        }
      ]
    },
    {
      label: 'Finanzas & Equipo',
      items: [
        {
          id: '/master/finanzas',
          route: '/master/finanzas',
          label: 'Finanzas Globales',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          )
        },
        {
          id: '/master/bonos',
          route: '/master/bonos',
          label: 'Historial de Bonos',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
          )
        },
        {
          id: 'employees',
          tab: 'employees',
          label: 'Acceso Empleados',
          badge: counts.employees > 0 ? counts.employees : null,
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          )
        },
        {
          id: '/master/nuevo-empleado',
          route: '/master/nuevo-empleado',
          label: 'Nuevo Empleado',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="20" y1="8" x2="20" y2="14" />
              <line x1="23" y1="11" x2="17" y2="11" />
            </svg>
          )
        }
      ]
    },
    {
      label: 'Comunicación',
      items: [
        {
          id: 'broadcast',
          tab: 'broadcast',
          label: 'Difusión Push',
          badge: 'PUSH',
          badgeType: 'push',
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          )
        }
      ]
    }
  ];

  const masterDisplayName = currentUser?.name || 'Admin Master';
  const masterInitial = masterDisplayName.charAt(0).toUpperCase();

  return (
    <div className={`md-shell ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      {/* Mobile Backdrop */}
      <div className="md-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      {/* PERSISTENT SIDEBAR */}
      <aside className="md-sidebar" aria-label="Navegación Panel Master">
        <div className="md-sidebar-header">
          <button
            type="button"
            className="md-sidebar-brand"
            onClick={() => handleNavClick({ tab: 'general' })}
            title="Ir al Resumen Ejecutivo"
          >
            <img src={logo} alt="Landa" className="md-sidebar-logo" />
            <div className="md-sidebar-brand-text">
              <span className="md-sidebar-brand-name">LANDA</span>
              <span className="md-sidebar-brand-tag">Master Console</span>
            </div>
          </button>

          <button
            type="button"
            className="md-collapse-btn"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }}
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        </div>

        <nav className="md-sidebar-nav">
          {navGroups.map((group) => (
            <div key={group.label} className="md-nav-group">
              <div className="md-nav-group-label">{group.label}</div>
              {group.items.map((item) => {
                const isActive = currentKey === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`md-nav-item ${isActive ? 'active' : ''} ${item.hasAlert ? 'has-alert' : ''}`}
                    onClick={() => handleNavClick(item)}
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="md-nav-item-left">
                      <span className="md-nav-icon">{item.icon}</span>
                      <span className="md-nav-label">{item.label}</span>
                    </span>
                    {item.badge !== null && item.badge !== undefined && (
                      <span className={`md-nav-badge ${item.badgeType || ''}`}>{item.badge}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="md-sidebar-footer">
          <div className="md-profile-card">
            <div className="md-profile-avatar">
              {masterInitial}
              <span className="md-profile-online-dot" title="En línea" />
            </div>
            <div className="md-profile-meta">
              <span className="md-profile-name">{masterDisplayName}</span>
              <span className="md-profile-role">● Master en Línea</span>
            </div>
          </div>

          <div className="md-sidebar-footer-actions">
            <button
              type="button"
              className="md-footer-btn"
              onClick={handlePasswordClick}
              title="Cambiar contraseña Master"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Clave</span>
            </button>
            <button
              type="button"
              className="md-footer-btn danger"
              onClick={() => {
                setMobileOpen(false);
                setLogoutModalOpen(true);
              }}
              title="Cerrar sesión Master"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Salir</span>
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN COLUMN */}
      <div className="md-main-column">
        {/* TOPBAR */}
        <header className="md-topbar">
          <div className="md-topbar-left">
            <button
              type="button"
              className="md-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir navegación"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <div className="md-page-heading">
              <div className="md-breadcrumb">
                <span>LANDA Master</span>
                <span>/</span>
                <span>{meta.group}</span>
              </div>
              <h1 className="md-page-title">{meta.title}</h1>
            </div>
          </div>

          <div className="md-topbar-right">
            <form className="md-quick-search" onSubmit={handleSearchSubmit}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Buscar usuario o correo..."
                value={quickSearchValue}
                onChange={(e) => setQuickSearchValue(e.target.value)}
              />
            </form>

            {lastUpdated && (
              <span className="md-sync-pill" title="Última sincronización con Supabase">
                ● {lastUpdated}
              </span>
            )}

            <ThemeToggleButton variant="topbar" />

            {onRefresh && (
              <button
                type="button"
                className={`md-topbar-btn ${isRefreshing ? 'spinning' : ''}`}
                onClick={onRefresh}
                title="Actualizar datos en tiempo real"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
              </button>
            )}

            {/* Pending Approvals Notification Center */}
            <div className="md-popover-anchor" ref={pendingRef}>
              <button
                type="button"
                className="md-topbar-btn"
                onClick={() => {
                  setPendingOpen((v) => !v);
                  setQuickActionsOpen(false);
                }}
                title="Centro de Pendientes y Alertas"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {totalPendingAlerts > 0 && <span className="md-bell-count">{totalPendingAlerts}</span>}
              </button>

              {pendingOpen && (
                <div className="md-popover">
                  <div className="md-popover-header">
                    <strong>Centro de Pendientes</strong>
                    <span>{totalPendingAlerts} por revisar</span>
                  </div>
                  <div className="md-popover-list">
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/conductores' })}
                    >
                      <span className="md-popover-item-left">🚗 Conductores pendientes</span>
                      <span className={`md-nav-badge ${counts.pendingDrivers > 0 ? 'warning' : ''}`}>
                        {counts.pendingDrivers || 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/restaurantes' })}
                    >
                      <span className="md-popover-item-left">🏪 Restaurantes pendientes</span>
                      <span className={`md-nav-badge ${counts.pendingRestaurants > 0 ? 'warning' : ''}`}>
                        {counts.pendingRestaurants || 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/publicaciones' })}
                    >
                      <span className="md-popover-item-left">📰 Publicaciones pendientes</span>
                      <span className={`md-nav-badge ${counts.pendingPosts > 0 ? 'warning' : ''}`}>
                        {counts.pendingPosts || 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ tab: 'public_chat' })}
                    >
                      <span className="md-popover-item-left">💬 Alertas chat público</span>
                      <span className={`md-nav-badge ${counts.toxicChat > 0 ? 'alert' : ''}`}>
                        {counts.toxicChat || 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/comercio' })}
                    >
                      <span className="md-popover-item-left">🛍️ Comercio Landa (pendientes)</span>
                      <span className={`md-nav-badge ${commercePendingCount > 0 ? 'warning' : ''}`}>
                        {commercePendingCount}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Actions Menu */}
            <div className="md-popover-anchor" ref={quickActionsRef}>
              <button
                type="button"
                className="md-quick-action-btn"
                onClick={() => {
                  setQuickActionsOpen((v) => !v);
                  setPendingOpen(false);
                }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Acción Rápida</span>
              </button>

              {quickActionsOpen && (
                <div className="md-popover compact">
                  <div className="md-popover-header">
                    <strong>Acciones Rápidas</strong>
                  </div>
                  <div className="md-popover-list">
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/nuevo-empleado' })}
                    >
                      <span className="md-popover-item-left">👤 Nuevo Empleado</span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ tab: 'broadcast' })}
                    >
                      <span className="md-popover-item-left">📢 Enviar Difusión Push</span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/bonos' })}
                    >
                      <span className="md-popover-item-left">⚡ Historial de Bonos</span>
                    </button>
                    <button
                      type="button"
                      className="md-popover-item"
                      onClick={() => handleNavClick({ route: '/master/finanzas' })}
                    >
                      <span className="md-popover-item-left">💰 Ver Finanzas Globales</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* DYNAMIC WORKSPACE CONTENT */}
        <main className={`md-content ${embeddedSubpage ? 'md-embedded-subpage' : ''}`}>
          {children}
        </main>
      </div>

      <LogoutConfirmModal
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
        userName={masterDisplayName}
        roleLabel="Administrador Master"
        loading={loggingOut}
      />
    </div>
  );
}

export default MasterDashboardLayout;

