import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { analyzeMessageContent } from '../utils/offensiveContentFilter';
import EmployeeDashboardLayout from './employee/EmployeeDashboardLayout';

function EmployeeDashboard() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [stats, setStats] = useState({
    pendingPosts: 0,
    tickets: 0,
    reports: 0
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let localUser = null;
    const savedUser = localStorage.getItem('landa_user');
    if (savedUser) {
      try {
        localUser = JSON.parse(savedUser);
        setUser(localUser);
      } catch (e) {
        console.error(e);
      }
    }

    const loadEmployeeProfile = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id || localUser?.id;
        const userEmail = session?.user?.email || localUser?.email;

        if (userId || userEmail) {
          const [userRes, empRes] = await Promise.all([
            userId
              ? supabase.from('users').select('*').eq('id', userId).maybeSingle()
              : (userEmail ? supabase.from('users').select('*').eq('email', userEmail).maybeSingle() : Promise.resolve({ data: null })),
            userId
              ? supabase.from('empleado').select('*').eq('id', userId).maybeSingle()
              : (userEmail ? supabase.from('empleado').select('*').eq('email', userEmail).maybeSingle() : Promise.resolve({ data: null }))
          ]);

          const dbUser = userRes?.data;
          const dbEmp = empRes?.data;

          const fullNameParts = [
            dbUser?.name || dbEmp?.name || session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name || localUser?.name,
            dbUser?.last_name || dbEmp?.last_name || localUser?.last_name
          ].filter(Boolean).map((s) => String(s).trim());

          const fullName = fullNameParts.join(' ').trim();
          const finalName = fullName || dbUser?.name || dbEmp?.name || localUser?.name || userEmail?.split('@')[0] || 'Empleado';

          setUser({
            ...localUser,
            id: userId || localUser?.id,
            email: userEmail || localUser?.email,
            name: finalName,
            avatar: dbUser?.avatar || session?.user?.user_metadata?.avatar || localUser?.avatar,
            specialties: dbUser?.specialties || localUser?.specialties || ['moderation', 'support', 'reports', 'finances']
          });
        }
      } catch (err) {
        console.error('Error fetching employee profile from DB:', err);
      }
    };

    loadEmployeeProfile();
    loadMetrics();
  }, []);

  const loadMetrics = async () => {
    setLoading(true);
    try {
      const [postsRes, contactRes, chatRes, ridesRes, ordersRes] = await Promise.all([
        supabase.from('posts').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('mensajes_contacto').select('id', { count: 'exact', head: true }),
        supabase.from('public_messages').select('id, text, from_email, media_type').order('created_at', { ascending: false }).limit(100),
        supabase.from('rides').select('id', { count: 'exact', head: true }).in('status', ['cancelled', 'canceled']),
        supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['cancelled', 'canceled'])
      ]);

      let flaggedChatCount = 0;
      if (!chatRes.error && Array.isArray(chatRes.data)) {
        chatRes.data.forEach((m) => {
          if (m.from_email === 'master@landa.com' || m.media_type === 'announcement') return;
          const a = analyzeMessageContent(m.text);
          if (a.level === 'toxic' || a.level === 'suspicious') flaggedChatCount += 1;
        });
      }

      setStats({
        pendingPosts: postsRes.count || 0,
        tickets: contactRes.count || 0,
        reports: flaggedChatCount + (ridesRes.count || 0) + (ordersRes.count || 0)
      });
    } catch (e) {
      console.error('Error loading employee metrics:', e);
    } finally {
      setLoading(false);
    }
  };

  const today = new Date();
  const greeting = today.getHours() < 12 ? 'Buenos días' : today.getHours() < 18 ? 'Buenas tardes' : 'Buenas noches';
  const dateStr = today.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  const formattedDate = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);

  const specialties = user?.specialties || ['moderation', 'support', 'reports', 'finances'];
  const hasModerationPermission = specialties.includes('moderation');
  const hasSupportPermission = specialties.includes('support');
  const hasReportsPermission = specialties.includes('reports');
  const hasFinancesPermission = specialties.includes('finances');

  const specialtyLabels = {
    moderation: 'Moderación',
    support: 'Soporte',
    reports: 'Reportes',
    finances: 'Finanzas'
  };

  const operationsList = [
    ...(hasModerationPermission || hasSupportPermission
      ? [
          {
            id: 'posts',
            title: 'Moderación de Publicaciones',
            desc: 'Aprobar o rechazar contenido de la comunidad',
            badge: stats.pendingPosts,
            iconBg: 'rgba(99, 102, 241, 0.16)',
            iconColor: '#818cf8',
            cta: 'Abrir →',
            onClick: () => navigate('/empleado/publicaciones')
          }
        ]
      : []),
    ...(hasFinancesPermission
      ? [
          {
            id: 'finances',
            title: 'Finanzas y Comisiones',
            desc: 'Consulta de domicilios, viajes y suscripciones',
            badge: 'COP',
            iconBg: 'rgba(34, 197, 94, 0.15)',
            iconColor: '#4ade80',
            cta: 'Abrir →',
            onClick: () => navigate('/empleado/finanzas')
          },
          {
            id: 'bonuses',
            title: 'Historial de Bonos',
            desc: 'Seguimiento de bonos operativos asignados',
            badge: '⚡',
            iconBg: 'rgba(245, 158, 11, 0.15)',
            iconColor: '#fbbf24',
            cta: 'Abrir →',
            onClick: () => navigate('/empleado/bonos')
          }
        ]
      : []),
    ...(hasSupportPermission
      ? [
          {
            id: 'support',
            title: 'Centro de Soporte',
            desc: 'Atención de tickets y solicitudes técnicas',
            badge: stats.tickets,
            iconBg: 'rgba(56, 189, 248, 0.15)',
            iconColor: '#38bdf8',
            cta: 'Abrir →',
            onClick: () => navigate('/empleado/soporte')
          }
        ]
      : []),
    ...(hasReportsPermission
      ? [
          {
            id: 'reports',
            title: 'Incidencias y Reportes',
            desc: 'Revisión de alertas de comunidad y seguridad',
            badge: stats.reports,
            iconBg: 'rgba(244, 63, 94, 0.15)',
            iconColor: '#fb7185',
            cta: 'Abrir →',
            onClick: () => navigate('/empleado/reportes')
          }
        ]
      : [])
  ];

  return (
    <EmployeeDashboardLayout
      activeSection="/empleado"
      user={user}
      pendingPostsCount={stats.pendingPosts}
      ticketsCount={stats.tickets}
      reportsCount={stats.reports}
      onRefresh={loadMetrics}
      isRefreshing={loading}
    >
      {/* EXECUTIVE WELCOME STRIP */}
      <section
        className="md-overview-welcome"
        style={{
          background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.24) 0%, rgba(15, 23, 42, 0.95) 62%, rgba(56, 189, 248, 0.14) 100%)',
          borderColor: 'rgba(56, 189, 248, 0.26)'
        }}
      >
        <div>
          <h2 className="md-welcome-title">
            {greeting}, <span style={{ color: '#60a5fa' }}>{user?.name || 'Empleado'}</span>
          </h2>
          <p className="md-welcome-sub">
            Panel operativo del equipo LANDA • Especialidades:{' '}
            {specialties.map((s) => specialtyLabels[s] || s).join(' • ')}
          </p>
        </div>

        <div className="md-welcome-pills">
          <span className="md-date-pill">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>{formattedDate}</span>
          </span>
          <img
            src={user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.name || 'Empleado')}&background=2563eb&color=fff`}
            alt="Avatar Empleado"
            style={{ width: '44px', height: '44px', borderRadius: '12px', border: '2px solid rgba(96, 165, 250, 0.45)', objectFit: 'cover' }}
          />
        </div>
      </section>

      {/* ROW 1: 4 EXECUTIVE KPI CARDS */}
      <section className="md-kpi-grid">
        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#6366f1' }}
          onClick={() => navigate('/empleado/publicaciones')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}>
              🛡️
            </div>
            <span className={`md-kpi-trend ${stats.pendingPosts > 0 ? 'amber' : 'green'}`}>
              {stats.pendingPosts > 0 ? 'Por moderar' : 'Al día'}
            </span>
          </div>
          <div>
            <h3 className="md-kpi-value">{stats.pendingPosts}</h3>
            <div className="md-kpi-label">Posts Pendientes</div>
            <div className="md-kpi-meta">Cola de publicación en tiempo real</div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#38bdf8' }}
          onClick={() => hasSupportPermission && navigate('/empleado/soporte')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
              🎧
            </div>
            <span className="md-kpi-trend cyan">Ver tickets →</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{stats.tickets}</h3>
            <div className="md-kpi-label">Tickets Soporte</div>
            <div className="md-kpi-meta">Solicitudes de usuarios y aliados</div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#f59e0b' }}
          onClick={() => hasReportsPermission && navigate('/empleado/reportes')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
              🚩
            </div>
            <span className="md-kpi-trend amber">Revisar →</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{stats.reports}</h3>
            <div className="md-kpi-label">Reportes Activos</div>
            <div className="md-kpi-meta">Chat ofensivo y cancelaciones</div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#22c55e' }}
          onClick={() => hasFinancesPermission && navigate('/empleado/finanzas')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>
              ✅
            </div>
            <span className="md-kpi-trend green">Habilitado</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{specialties.length}</h3>
            <div className="md-kpi-label">Módulos Asignados</div>
            <div className="md-kpi-meta">Permisos activos de tu rol</div>
          </div>
        </div>
      </section>

      {/* ROW 2: 2-COLUMN BENTO (OPERACIONES + TAREAS PRIORITARIAS) */}
      <section className="md-bento-bottom">
        {/* Módulos Operativos */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Gestión Rápida de Operaciones</h3>
              <p className="md-card-subtitle">Accesos directos habilitados según tus especialidades</p>
            </div>
          </div>

          <div className="md-queue-list">
            {operationsList.map((op) => (
              <div key={op.id} className="md-queue-item">
                <div className="md-queue-left">
                  <div className="md-queue-icon" style={{ background: op.iconBg, color: op.iconColor }}>
                    <strong style={{ fontSize: '0.88rem' }}>{op.badge}</strong>
                  </div>
                  <div>
                    <h4 className="md-queue-title">{op.title}</h4>
                    <p className="md-queue-desc">{op.desc}</p>
                  </div>
                </div>
                <div className="md-queue-right">
                  <button type="button" className="md-queue-cta" onClick={op.onClick}>
                    {op.cta}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tareas Prioritarias */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Tareas Prioritarias del Turno</h3>
              <p className="md-card-subtitle">Elementos recomendados para atender a continuación</p>
            </div>
          </div>

          <div className="md-queue-list">
            {hasReportsPermission && (
              <div className="md-queue-item">
                <div className="md-queue-left">
                  <div className="md-queue-icon" style={{ background: 'rgba(249, 115, 22, 0.15)', color: '#fb923c' }}>
                    🚩
                  </div>
                  <div>
                    <h4 className="md-queue-title">Reportes e Incidencias</h4>
                    <p className="md-queue-desc">{stats.reports} alertas y cancelaciones detectadas en tiempo real</p>
                  </div>
                </div>
                <div className="md-queue-right">
                  <button
                    type="button"
                    className="md-queue-cta"
                    onClick={() => navigate('/empleado/reportes')}
                  >
                    Atender →
                  </button>
                </div>
              </div>
            )}

            {(hasModerationPermission || hasSupportPermission) && (
              <div className="md-queue-item">
                <div className="md-queue-left">
                  <div className="md-queue-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}>
                    🛡️
                  </div>
                  <div>
                    <h4 className="md-queue-title">Moderación de Posts</h4>
                    <p className="md-queue-desc">{stats.pendingPosts} publicaciones esperando revisión en tiempo real</p>
                  </div>
                </div>
                <div className="md-queue-right">
                  <button
                    type="button"
                    className="md-queue-cta"
                    onClick={() => navigate('/empleado/publicaciones')}
                  >
                    Revisar →
                  </button>
                </div>
              </div>
            )}

            {hasSupportPermission && (
              <div className="md-queue-item">
                <div className="md-queue-left">
                  <div className="md-queue-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                    🎧
                  </div>
                  <div>
                    <h4 className="md-queue-title">Bandeja de Soporte</h4>
                    <p className="md-queue-desc">{stats.tickets} solicitudes de atención al cliente registradas</p>
                  </div>
                </div>
                <div className="md-queue-right">
                  <button
                    type="button"
                    className="md-queue-cta"
                    onClick={() => navigate('/empleado/soporte')}
                  >
                    Ver →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </EmployeeDashboardLayout>
  );
}

export default EmployeeDashboard;
