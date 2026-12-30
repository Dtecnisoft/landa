import { useMemo, useState } from 'react';

function formatCOP(amount) {
  const num = Number(amount) || 0;
  return `$${num.toLocaleString('es-CO')}`;
}

function MasterOverviewSection({
  greeting,
  formattedDate,
  userCount,
  postCount,
  usersList = [],
  ordersList = [],
  ridesList = [],
  employeesList = [],
  recentActivities = [],
  loadingActivities = false,
  pendingDriversCount = 0,
  pendingRestaurantsCount = 0,
  pendingPostsCount = 0,
  toxicChatCount = 0,
  onSelectTab,
  onNavigate
}) {
  const [hoveredDay, setHoveredDay] = useState(null);

  const totalPending =
    pendingDriversCount + pendingRestaurantsCount + pendingPostsCount + toxicChatCount;

  const activeRidesCount = useMemo(
    () =>
      ridesList.filter((r) => {
        const s = String(r.status || '').toLowerCase();
        return s === 'in_progress' || s === 'accepted' || s === 'active' || s.includes('curso');
      }).length,
    [ridesList]
  );

  const totalOrdersVolume = useMemo(
    () =>
      ordersList.reduce(
        (sum, o) => sum + (Number(o.total_price || o.total || 0) || 0),
        0
      ),
    [ordersList]
  );

  // Role distribution computed from usersList
  const roleDistribution = useMemo(() => {
    const counts = {
      client: 0,
      driver: 0,
      restaurant: 0,
      employee: 0,
      admin: 0
    };

    usersList.forEach((u) => {
      const r = (u.role || 'client').toLowerCase();
      if (r === 'driver' || r === 'conductor') counts.driver += 1;
      else if (r === 'restaurant' || r === 'restaurante') counts.restaurant += 1;
      else if (r === 'employee' || r === 'empleado') counts.employee += 1;
      else if (r === 'admin' || r === 'master') counts.admin += 1;
      else counts.client += 1;
    });

    const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
    return [
      { key: 'client', label: 'Clientes', count: counts.client, pct: Math.round((counts.client / total) * 100), color: '#6366f1' },
      { key: 'driver', label: 'Conductores', count: counts.driver, pct: Math.round((counts.driver / total) * 100), color: '#38bdf8' },
      { key: 'restaurant', label: 'Restaurantes', count: counts.restaurant, pct: Math.round((counts.restaurant / total) * 100), color: '#f59e0b' },
      { key: 'employee', label: 'Empleados', count: counts.employee, pct: Math.round((counts.employee / total) * 100), color: '#22c55e' },
      { key: 'admin', label: 'Admins', count: counts.admin, pct: Math.round((counts.admin / total) * 100), color: '#a855f7' }
    ];
  }, [usersList]);

  // 7-day operational bar chart (Orders vs Rides)
  const last7DaysData = useMemo(() => {
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      buckets.push({
        key,
        label: dayNames[d.getDay()],
        fullDate: d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' }),
        orders: 0,
        rides: 0
      });
    }

    const bucketMap = Object.fromEntries(buckets.map((b) => [b.key, b]));

    ordersList.forEach((o) => {
      if (!o.created_at) return;
      const d = new Date(o.created_at);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (bucketMap[key]) bucketMap[key].orders += 1;
    });

    ridesList.forEach((r) => {
      if (!r.created_at) return;
      const d = new Date(r.created_at);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (bucketMap[key]) bucketMap[key].rides += 1;
    });

    const maxVal = Math.max(
      1,
      ...buckets.map((b) => Math.max(b.orders, b.rides))
    );

    return { buckets, maxVal };
  }, [ordersList, ridesList]);

  // SVG Donut ring geometry
  const donutRadius = 60;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    const total = roleDistribution.reduce((sum, item) => sum + item.count, 0) || 1;
    let cumulative = 0;
    return roleDistribution
      .filter((item) => item.count > 0)
      .map((item) => {
        const ratio = item.count / total;
        const dashLength = ratio * donutCircumference;
        const offset = -cumulative * donutCircumference;
        cumulative += ratio;
        return {
          ...item,
          dashArray: `${Math.max(2, dashLength - 2)} ${donutCircumference}`,
          dashOffset: offset
        };
      });
  }, [roleDistribution, donutCircumference]);

  const queueItems = [
    {
      id: 'drivers',
      title: 'Solicitudes de Conductores',
      desc: 'Verificación de documentos y vehículos',
      count: pendingDriversCount,
      iconBg: 'rgba(244, 63, 94, 0.14)',
      iconColor: '#fb7185',
      action: () => onNavigate('/master/conductores')
    },
    {
      id: 'restaurants',
      title: 'Solicitudes de Restaurantes',
      desc: 'Nuevos aliados gastronómicos por aprobar',
      count: pendingRestaurantsCount,
      iconBg: 'rgba(245, 158, 11, 0.14)',
      iconColor: '#fbbf24',
      action: () => onNavigate('/master/restaurantes')
    },
    {
      id: 'posts',
      title: 'Publicaciones Pendientes',
      desc: `${postCount} publicaciones totales en comunidad`,
      count: pendingPostsCount,
      iconBg: 'rgba(99, 102, 241, 0.16)',
      iconColor: '#818cf8',
      action: () => onNavigate('/master/publicaciones')
    },
    {
      id: 'chat',
      title: 'Alertas en Chat Público',
      desc: 'Mensajes marcados por contenido ofensivo',
      count: toxicChatCount,
      iconBg: 'rgba(239, 68, 68, 0.16)',
      iconColor: '#f87171',
      action: () => onSelectTab('public_chat')
    }
  ];

  const totalDisplayedUsers = userCount > 0 ? userCount : usersList.length;

  return (
    <>
      {/* EXECUTIVE WELCOME STRIP */}
      <section className="md-overview-welcome">
        <div>
          <h2 className="md-welcome-title">{greeting}, Master</h2>
          <p className="md-welcome-sub">
            Centro de control operativo, analítica en tiempo real y auditoría integral de LANDA.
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
          <span className="md-date-pill" style={{ color: '#4ade80', borderColor: 'rgba(34, 197, 94, 0.25)' }}>
            ● Tiempo Real Activo
          </span>
        </div>
      </section>

      {/* ROW 1: 4 EXECUTIVE KPI CARDS */}
      <section className="md-kpi-grid">
        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#6366f1' }}
          onClick={() => onSelectTab('users_directory')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <span className="md-kpi-trend green">Directorio →</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{totalDisplayedUsers.toLocaleString()}</h3>
            <div className="md-kpi-label">Usuarios Registrados</div>
            <div className="md-kpi-meta">
              {employeesList.length} empleados • {roleDistribution.find((r) => r.key === 'driver')?.count || 0} conductores
            </div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#22c55e' }}
          onClick={() => onSelectTab('restaurants')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </div>
            <span className="md-kpi-trend green">{formatCOP(totalOrdersVolume)}</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{ordersList.length.toLocaleString()}</h3>
            <div className="md-kpi-label">Pedidos Restaurantes</div>
            <div className="md-kpi-meta">
              {roleDistribution.find((r) => r.key === 'restaurant')?.count || 0} restaurantes en plataforma
            </div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': '#38bdf8' }}
          onClick={() => onSelectTab('drivers')}
        >
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
              </svg>
            </div>
            <span className="md-kpi-trend cyan">● {activeRidesCount} en curso</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{ridesList.length.toLocaleString()}</h3>
            <div className="md-kpi-label">Viajes & Flota GPS</div>
            <div className="md-kpi-meta">Monitoreo de telemetría en vivo</div>
          </div>
        </div>

        <div
          className="md-kpi-card"
          style={{ '--kpi-accent': totalPending > 0 ? '#f59e0b' : '#22c55e' }}
          onClick={() => {
            if (pendingDriversCount > 0) onNavigate('/master/conductores');
            else if (pendingRestaurantsCount > 0) onNavigate('/master/restaurantes');
            else if (pendingPostsCount > 0) onNavigate('/master/publicaciones');
            else onSelectTab('public_chat');
          }}
        >
          <div className="md-kpi-top">
            <div
              className="md-kpi-icon"
              style={{
                background: totalPending > 0 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(34, 197, 94, 0.15)',
                color: totalPending > 0 ? '#fbbf24' : '#4ade80'
              }}
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>
            <span className={`md-kpi-trend ${totalPending > 0 ? 'amber' : 'green'}`}>
              {totalPending > 0 ? 'Requiere atención' : 'Todo al día'}
            </span>
          </div>
          <div>
            <h3 className="md-kpi-value">{totalPending}</h3>
            <div className="md-kpi-label">Pendientes de Revisión</div>
            <div className="md-kpi-meta">Aprobaciones y moderación de chat</div>
          </div>
        </div>
      </section>

      {/* ROW 2: VISUAL ANALYTICS (7/5 BENTO GRID) */}
      <section className="md-bento-analytics">
        {/* Bar Chart: 7-Day Operational Activity */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Actividad Operativa (Últimos 7 días)</h3>
              <p className="md-card-subtitle">Comparativa diaria de pedidos gastronómicos y viajes solicitados</p>
            </div>
            <div className="md-chart-legend">
              <span className="md-legend-item">
                <span className="md-legend-dot" style={{ background: '#6366f1' }} /> Pedidos
              </span>
              <span className="md-legend-item">
                <span className="md-legend-dot" style={{ background: '#38bdf8' }} /> Viajes
              </span>
            </div>
          </div>

          <div className="md-bar-chart-wrap">
            <div className="md-bar-chart-grid">
              {last7DaysData.buckets.map((day) => {
                const ordersPct = Math.max(6, Math.round((day.orders / last7DaysData.maxVal) * 100));
                const ridesPct = Math.max(6, Math.round((day.rides / last7DaysData.maxVal) * 100));
                return (
                  <div
                    key={day.key}
                    className="md-bar-col"
                    onMouseEnter={() => setHoveredDay(day)}
                    onMouseLeave={() => setHoveredDay(null)}
                  >
                    <div className="md-bar-pair">
                      <div
                        className="md-bar orders"
                        style={{ height: `${ordersPct}%` }}
                        title={`${day.fullDate}: ${day.orders} pedidos`}
                      />
                      <div
                        className="md-bar rides"
                        style={{ height: `${ridesPct}%` }}
                        title={`${day.fullDate}: ${day.rides} viajes`}
                      />
                    </div>
                    <span className="md-bar-label">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="md-bar-summary-strip">
            {hoveredDay ? (
              <span>
                <strong>{hoveredDay.fullDate}:</strong> {hoveredDay.orders} pedidos • {hoveredDay.rides} viajes
              </span>
            ) : (
              <span>
                Total histórico cargado: <strong>{ordersList.length}</strong> pedidos y <strong>{ridesList.length}</strong> viajes
              </span>
            )}
            <button
              type="button"
              className="md-queue-cta"
              onClick={() => onNavigate('/master/finanzas')}
            >
              Ver Finanzas →
            </button>
          </div>
        </div>

        {/* Donut Chart: User Distribution by Role */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Distribución por Roles</h3>
              <p className="md-card-subtitle">Composición actual de cuentas en la plataforma</p>
            </div>
          </div>

          <div className="md-donut-layout">
            <div className="md-donut-svg-wrap">
              <svg viewBox="0 0 160 160" width="162" height="162">
                <circle
                  cx="80"
                  cy="80"
                  r={donutRadius}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.12)"
                  strokeWidth="18"
                />
                <g transform="rotate(-90 80 80)">
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.key}
                      cx="80"
                      cy="80"
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      strokeLinecap="butt"
                    />
                  ))}
                </g>
              </svg>
              <div className="md-donut-center">
                <span className="md-donut-total">{usersList.length}</span>
                <span className="md-donut-caption">Cuentas</span>
              </div>
            </div>

            <div className="md-donut-legend">
              {roleDistribution.map((item) => (
                <div key={item.key} className="md-donut-row">
                  <span className="md-donut-row-left">
                    <span className="md-legend-dot" style={{ background: item.color }} />
                    <span>{item.label}</span>
                  </span>
                  <span className="md-donut-row-val">
                    {item.count} <span style={{ color: '#64748b', fontWeight: 500 }}>({item.pct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ROW 3: PENDING APPROVALS QUEUE + RECENT ACTIVITY & SYSTEM HEALTH */}
      <section className="md-bento-bottom">
        {/* Pending Approvals Queue */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Cola de Aprobaciones y Moderación</h3>
              <p className="md-card-subtitle">Acciones prioritarias pendientes de revisión Master</p>
            </div>
            <span className={`md-kpi-trend ${totalPending > 0 ? 'amber' : 'green'}`}>
              {totalPending} pendientes
            </span>
          </div>

          <div className="md-queue-list">
            {queueItems.map((item) => (
              <div key={item.id} className="md-queue-item">
                <div className="md-queue-left">
                  <div
                    className="md-queue-icon"
                    style={{ background: item.iconBg, color: item.iconColor }}
                  >
                    <strong style={{ fontSize: '0.95rem' }}>{item.count}</strong>
                  </div>
                  <div>
                    <h4 className="md-queue-title">{item.title}</h4>
                    <p className="md-queue-desc">{item.desc}</p>
                  </div>
                </div>
                <div className="md-queue-right">
                  <button type="button" className="md-queue-cta" onClick={item.action}>
                    Revisar →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* System Health + Recent Activity */}
        <div className="md-card">
          <div className="md-card-header">
            <div>
              <h3 className="md-card-title">Salud del Sistema y Actividad Reciente</h3>
              <p className="md-card-subtitle">Servicios críticos de LANDA y últimos eventos registrados</p>
            </div>
          </div>

          <div className="md-health-strip">
            <div className="md-health-pill">
              <span className="md-health-pill-left">
                <span className="status-dot green" /> Supabase DB
              </span>
              <span className="md-health-status">Operativo</span>
            </div>
            <div className="md-health-pill">
              <span className="md-health-pill-left">
                <span className="status-dot green" /> Telemetría GPS
              </span>
              <span className="md-health-status">En Vivo</span>
            </div>
            <div className="md-health-pill">
              <span className="md-health-pill-left">
                <span className="status-dot green" /> Auditoría Equipo
              </span>
              <span className="md-health-status">Activa</span>
            </div>
            <div className="md-health-pill">
              <span className="md-health-pill-left">
                <span className="status-dot blue" /> Respaldos Cloud
              </span>
              <span className="md-health-status blue">Sincronizado</span>
            </div>
          </div>

          <div className="md-activity-list">
            {loadingActivities ? (
              <div className="md-activity-item">
                <span className="md-activity-text">Cargando actividad reciente...</span>
              </div>
            ) : recentActivities.length > 0 ? (
              recentActivities.slice(0, 6).map((act, idx) => (
                <div key={act.id || idx} className="md-activity-item">
                  <span className="md-activity-text">
                    <strong>{act.title || act.type || 'Evento'}</strong>
                    {act.description ? ` — ${act.description}` : ''}
                  </span>
                  <span className="md-activity-time">{act.time || 'reciente'}</span>
                </div>
              ))
            ) : (
              <div className="md-activity-item">
                <span className="md-activity-text">Sin novedades recientes registradas.</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

export default MasterOverviewSection;

