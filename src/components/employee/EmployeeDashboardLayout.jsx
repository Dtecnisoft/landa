import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import logo from '../../assets/images/logo.png';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/ToastContext';
import LogoutConfirmModal from '../LogoutConfirmModal';
import '../../styles/master-dashboard.css';

const EMPLOYEE_META = {
  '/empleado': { title: 'Resumen Operativo', group: 'Principal' },
  '/empleado/publicaciones': { title: 'Moderación de Publicaciones', group: 'Moderación y Soporte' },
  '/empleado/soporte': { title: 'Soporte y Atención al Cliente', group: 'Moderación y Soporte' },
  '/empleado/reportes': { title: 'Reportes e Incidencias', group: 'Moderación y Soporte' },
  '/empleado/finanzas': { title: 'Módulo Financiero', group: 'Finanzas' },
  '/empleado/bonos': { title: 'Historial de Bonos', group: 'Finanzas' }
};

function EmployeeDashboardLayout({
  activeSection,
  user: externalUser,
  pendingPostsCount: externalPendingPosts,
  ticketsCount: externalTicketsCount,
  reportsCount: externalReportsCount,
  onRefresh,
  isRefreshing = false,
  embeddedSubpage = false,
  children
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('landa_emp_sidebar_collapsed') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [localUser, setLocalUser] = useState(null);
  const [fetchedPendingPosts, setFetchedPendingPosts] = useState(0);
  const [fetchedTickets, setFetchedTickets] = useState(0);
  const [fetchedReports, setFetchedReports] = useState(0);

  const pendingRef = useRef(null);

  const user = externalUser || localUser;
  const pendingPosts =
    externalPendingPosts !== undefined && externalPendingPosts !== null
      ? externalPendingPosts
      : fetchedPendingPosts;
  const ticketsCount =
    externalTicketsCount !== undefined && externalTicketsCount !== null
      ? externalTicketsCount
      : fetchedTickets;
  const reportsCount =
    externalReportsCount !== undefined && externalReportsCount !== null
      ? externalReportsCount
      : fetchedReports;

  useEffect(() => {
    if (externalUser) return;
    let parsed = null;
    try {
      const saved = localStorage.getItem('landa_user');
      if (saved) {
        parsed = JSON.parse(saved);
        setLocalUser(parsed);
      }
    } catch (_) {}

    let active = true;
    const syncSpecialties = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const uid = session?.user?.id || parsed?.id;
        const email = session?.user?.email || parsed?.email;
        if (!uid && !email) return;
        const query = uid
          ? supabase.from('users').select('id, name, last_name, email, specialties, avatar').eq('id', uid).maybeSingle()
          : supabase.from('users').select('id, name, last_name, email, specialties, avatar').eq('email', email).maybeSingle();
        const { data } = await query;
        if (active && data) {
          setLocalUser((prev) => ({
            ...prev,
            ...data,
            name: `${data.name || ''} ${data.last_name || ''}`.trim() || prev?.name || 'Empleado',
            specialties: data.specialties || prev?.specialties || ['moderation', 'support', 'reports', 'finances']
          }));
        }
      } catch (_) {}
    };
    syncSpecialties();
    return () => {
      active = false;
    };
  }, [externalUser]);

  useEffect(() => {
    if (
      externalPendingPosts !== undefined &&
      externalTicketsCount !== undefined &&
      externalReportsCount !== undefined
    ) {
      return;
    }
    let active = true;
    Promise.all([
      supabase.from('posts').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('mensajes_contacto').select('id', { count: 'exact', head: true }),
      supabase.from('rides').select('id', { count: 'exact', head: true }).in('status', ['cancelled', 'canceled'])
    ]).then(([postsRes, contactRes, ridesRes]) => {
      if (!active) return;
      if (postsRes.count !== null) setFetchedPendingPosts(postsRes.count);
      if (contactRes.count !== null) setFetchedTickets(contactRes.count);
      if (ridesRes.count !== null) setFetchedReports(ridesRes.count);
    });
    return () => {
      active = false;
    };
  }, [externalPendingPosts, externalTicketsCount, externalReportsCount, location.pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (pendingRef.current && !pendingRef.current.contains(e.target)) {
        setPendingOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('landa_emp_sidebar_collapsed', String(next));
      } catch (_) {}
      return next;
    });
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    const empName = user?.name ? String(user.name).split(' ')[0] : 'Empleado';
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Error logging out:', e);
    } finally {
      setLoggingOut(false);
      setLogoutModalOpen(false);
    }
    localStorage.removeItem('landa_user');
    showToast(
      `¡Excelente labor hoy, ${empName}! Tu sesión de equipo Landa se ha cerrado de forma segura. 🛡️`,
      'info',
      '🛡️ ¡Hasta luego, Empleado!'
    );
    navigate('/');
  };

  const specialties = user?.specialties || ['moderation', 'support', 'reports', 'finances'];
  const hasModeration = specialties.includes('moderation');
  const hasSupport = specialties.includes('support');
  const hasReports = specialties.includes('reports');
  const hasFinances = specialties.includes('finances');

  const currentKey = activeSection || location.pathname;
  const meta = EMPLOYEE_META[currentKey] || { title: 'Panel de Empleado', group: 'LANDA Equipo' };

  const navGroups = [
    {
      label: 'Principal',
      items: [
        {
          id: '/empleado',
          label: 'Resumen Operativo',
          onClick: () => navigate('/empleado'),
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="9" rx="1.5" />
              <rect x="14" y="3" width="7" height="5" rx="1.5" />
              <rect x="14" y="12" width="7" height="9" rx="1.5" />
              <rect x="3" y="16" width="7" height="5" rx="1.5" />
            </svg>
          )
        }
      ]
    },
    {
      label: 'Moderación y Soporte',
      items: [
        ...(hasModeration || hasSupport
          ? [
              {
                id: '/empleado/publicaciones',
                label: 'Publicaciones',
                badge: pendingPosts > 0 ? pendingPosts : null,
                badgeType: pendingPosts > 0 ? 'warning' : null,
                hasAlert: pendingPosts > 0,
                onClick: () => navigate('/empleado/publicaciones'),
                icon: (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                )
              }
            ]
          : []),
        ...(hasSupport
          ? [
              {
                id: '/empleado/soporte',
                label: 'Tickets Soporte',
                badge: ticketsCount > 0 ? ticketsCount : null,
                badgeType: 'push',
                onClick: () => navigate('/empleado/soporte'),
                icon: (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                )
              }
            ]
          : []),
        ...(hasReports
          ? [
              {
                id: '/empleado/reportes',
                label: 'Reportes',
                badge: reportsCount > 0 ? reportsCount : null,
                badgeType: 'warning',
                hasAlert: reportsCount > 0,
                onClick: () => navigate('/empleado/reportes'),
                icon: (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                    <line x1="4" y1="22" x2="4" y2="15" />
                  </svg>
                )
              }
            ]
          : [])
      ]
    },
    ...(hasFinances
      ? [
          {
            label: 'Finanzas',
            items: [
              {
                id: '/empleado/finanzas',
                label: 'Finanzas',
                onClick: () => navigate('/empleado/finanzas'),
                icon: (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="12" y1="1" x2="12" y2="23" />
                    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                )
              },
              {
                id: '/empleado/bonos',
                label: 'Historial de Bonos',
                onClick: () => navigate('/empleado/bonos'),
                icon: (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                )
              }
            ]
          }
        ]
      : [])
  ];

  const displayName = user?.name || 'Empleado';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'E';

  const totalAlerts = pendingPosts + ticketsCount;

  return (
    <div className={`md-shell ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="md-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      <aside className="md-sidebar" aria-label="Navegación Panel de Empleado">
        <div className="md-sidebar-header">
          <button
            type="button"
            className="md-sidebar-brand"
            onClick={() => {
              setMobileOpen(false);
              navigate('/empleado');
            }}
          >
            <img src={logo} alt="Landa" className="md-sidebar-logo" />
            <div className="md-sidebar-brand-text">
              <span className="md-sidebar-brand-name">LANDA</span>
              <span className="md-sidebar-brand-tag" style={{ color: '#38bdf8' }}>Panel Empleado</span>
            </div>
          </button>

          <button
            type="button"
            className="md-collapse-btn"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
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
                    onClick={() => {
                      setMobileOpen(false);
                      item.onClick();
                    }}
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
            <div className="md-profile-avatar" style={{ background: 'linear-gradient(135deg, #2563eb 0%, #0284c7 100%)' }}>
              {initials}
              <span className="md-profile-online-dot" />
            </div>
            <div className="md-profile-meta">
              <span className="md-profile-name">{displayName}</span>
              <span className="md-profile-role">● Equipo en Línea</span>
            </div>
          </div>

          <div className="md-sidebar-footer-actions" style={{ gridTemplateColumns: '1fr' }}>
            <button
              type="button"
              className="md-footer-btn danger"
              onClick={() => {
                setMobileOpen(false);
                setLogoutModalOpen(true);
              }}
              title="Cerrar sesión"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="md-main-column">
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
                <span>LANDA Equipo</span>
                <span>/</span>
                <span>{meta.group}</span>
              </div>
              <h1 className="md-page-title">{meta.title}</h1>
            </div>
          </div>

          <div className="md-topbar-right">
            <span className="md-sync-pill">● Turno Activo</span>

            {onRefresh && (
              <button
                type="button"
                className={`md-topbar-btn ${isRefreshing ? 'spinning' : ''}`}
                onClick={onRefresh}
                title="Actualizar métricas"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
              </button>
            )}

            <div className="md-popover-anchor" ref={pendingRef}>
              <button
                type="button"
                className="md-topbar-btn"
                onClick={() => setPendingOpen((v) => !v)}
                title="Notificaciones y Tareas"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {totalAlerts > 0 && <span className="md-bell-count">{totalAlerts}</span>}
              </button>

              {pendingOpen && (
                <div className="md-popover">
                  <div className="md-popover-header">
                    <strong>Pendientes del Turno</strong>
                    <span>{totalAlerts} activos</span>
                  </div>
                  <div className="md-popover-list">
                    {(hasModeration || hasSupport) && (
                      <button
                        type="button"
                        className="md-popover-item"
                        onClick={() => {
                          setPendingOpen(false);
                          navigate('/empleado/publicaciones');
                        }}
                      >
                        <span className="md-popover-item-left">📰 Posts pendientes</span>
                        <span className={`md-nav-badge ${pendingPosts > 0 ? 'warning' : ''}`}>{pendingPosts}</span>
                      </button>
                    )}
                    {hasSupport && (
                      <button
                        type="button"
                        className="md-popover-item"
                        onClick={() => {
                          setPendingOpen(false);
                          navigate('/empleado/soporte');
                        }}
                      >
                        <span className="md-popover-item-left">🎧 Tickets de soporte</span>
                        <span className="md-nav-badge push">{ticketsCount}</span>
                      </button>
                    )}
                    {hasReports && (
                      <button
                        type="button"
                        className="md-popover-item"
                        onClick={() => {
                          setPendingOpen(false);
                          navigate('/empleado/reportes');
                        }}
                      >
                        <span className="md-popover-item-left">🚩 Reportes por revisar</span>
                        <span className="md-nav-badge warning">{reportsCount}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {(hasModeration || hasSupport) && (
              <button
                type="button"
                className="md-quick-action-btn"
                onClick={() => navigate('/empleado/publicaciones')}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <polyline points="22 4 12 14.01 9 11.01" />
                </svg>
                <span>Moderar Posts</span>
              </button>
            )}
          </div>
        </header>

        <main className={`md-content ${embeddedSubpage ? 'md-embedded-subpage' : ''}`}>
          {children}
        </main>
      </div>

      <LogoutConfirmModal
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
        userName={displayName}
        roleLabel="Equipo Empleado"
        loading={loggingOut}
      />
    </div>
  );
}

export default EmployeeDashboardLayout;

