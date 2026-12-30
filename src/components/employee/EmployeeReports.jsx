import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/ToastContext';
import { analyzeMessageContent } from '../../utils/offensiveContentFilter';

const RESOLVED_REPORTS_KEY = 'landa_resolved_reports_v1';

function loadResolvedMap() {
  try {
    return JSON.parse(localStorage.getItem(RESOLVED_REPORTS_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function saveResolvedMap(map) {
  try {
    localStorage.setItem(RESOLVED_REPORTS_KEY, JSON.stringify(map));
  } catch (_) {}
}

function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleString('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch (_) {
    return dateStr;
  }
}

function EmployeeReports() {
  const { showToast } = useToast();

  const [reportsList, setReportsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'chat' | 'ride' | 'order' | 'db_report' | 'resolved'
  const [searchQuery, setSearchQuery] = useState('');
  const [resolvedMap, setResolvedMap] = useState(() => loadResolvedMap());
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [processingId, setProcessingId] = useState(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const [dbReportsRes, chatRes, ridesRes, ordersRes] = await Promise.all([
        supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('public_messages').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('rides').select('*').in('status', ['cancelled', 'canceled']).order('created_at', { ascending: false }).limit(50),
        supabase.from('orders').select('*').in('status', ['cancelled', 'canceled']).order('created_at', { ascending: false }).limit(50)
      ]);

      const items = [];

      // 1. Denuncias directas en tabla reports (si existe)
      if (!dbReportsRes.error && Array.isArray(dbReportsRes.data)) {
        dbReportsRes.data.forEach((r) => {
          items.push({
            id: `db-report-${r.id}`,
            rawId: r.id,
            category: 'db_report',
            severity: 'high',
            title: r.reason || r.title || 'Denuncia de Usuario',
            description: r.description || r.details || r.comment || 'Reporte registrado en plataforma',
            actor: r.reporter_email || r.user_email || r.user_id || 'Usuario LANDA',
            created_at: r.created_at,
            status: r.status || 'open',
            raw: r
          });
        });
      }

      // 2. Mensajes ofensivos o sospechosos detectados en public_messages
      if (!chatRes.error && Array.isArray(chatRes.data)) {
        let approvedIds = [];
        try {
          approvedIds = JSON.parse(localStorage.getItem('landa_approved_chat_ids') || '[]');
        } catch (_) {}

        chatRes.data.forEach((msg) => {
          const isOfficial = msg.from_email === 'master@landa.com' || msg.media_type === 'announcement';
          if (isOfficial || approvedIds.includes(msg.id)) return;
          const analysis = analyzeMessageContent(msg.text);
          if (analysis.level === 'toxic' || analysis.level === 'suspicious') {
            items.push({
              id: `chat-${msg.id}`,
              rawId: msg.id,
              category: 'chat',
              severity: analysis.level === 'toxic' ? 'high' : 'medium',
              title: analysis.level === 'toxic' ? 'Contenido Ofensivo en Chat Público' : 'Mensaje Sospechoso en Chat Público',
              description: msg.text || '',
              actor: msg.from_name || msg.from_email || 'Usuario Chat',
              actorEmail: msg.from_email || '',
              matchedWords: analysis.matchedWords || [],
              created_at: msg.created_at,
              status: 'open',
              raw: msg
            });
          }
        });
      }

      // 3. Incidencias de viajes cancelados
      if (!ridesRes.error && Array.isArray(ridesRes.data)) {
        ridesRes.data.forEach((ride) => {
          items.push({
            id: `ride-${ride.id}`,
            rawId: ride.id,
            category: 'ride',
            severity: 'medium',
            title: `Viaje Cancelado #${String(ride.id).slice(-6)}`,
            description: `${ride.origin?.address || 'Origen'} → ${ride.destination?.address || 'Destino'}`,
            actor: ride.client_name || ride.client_id || 'Pasajero',
            created_at: ride.created_at,
            status: 'open',
            raw: ride
          });
        });
      }

      // 4. Incidencias de pedidos cancelados
      if (!ordersRes.error && Array.isArray(ordersRes.data)) {
        ordersRes.data.forEach((ord) => {
          items.push({
            id: `order-${ord.id}`,
            rawId: ord.id,
            category: 'order',
            severity: 'medium',
            title: `Pedido Cancelado #${ord.delivery_code || String(ord.id).slice(-6)}`,
            description: `Total: $${(Number(ord.total_price || ord.total || 0)).toLocaleString('es-CO')} COP`,
            actor: ord.user_id ? `Cliente #${String(ord.user_id).slice(-6)}` : 'Cliente',
            created_at: ord.created_at,
            status: 'open',
            raw: ord
          });
        });
      }

      items.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setReportsList(items);
    } catch (err) {
      console.error('Error loading reports:', err);
      showToast('Error al consultar incidencias y reportes.', 'error', 'Error de Carga');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const isResolved = (item) => Boolean(resolvedMap[item.id]) || item.status === 'resolved';

  const handleMarkResolved = async (item) => {
    const next = { ...resolvedMap, [item.id]: { resolvedAt: new Date().toISOString() } };
    setResolvedMap(next);
    saveResolvedMap(next);

    if (item.category === 'db_report') {
      try {
        await supabase.from('reports').update({ status: 'resolved' }).eq('id', item.rawId);
      } catch (_) {}
    }

    showToast('Incidencia marcada como resuelta.', 'success', 'Reporte Resuelto');
    if (selectedIncident?.id === item.id) setSelectedIncident(null);
  };

  const handleDeleteOffensiveChat = async (item) => {
    setProcessingId(item.id);
    try {
      const { error } = await supabase.from('public_messages').delete().eq('id', item.rawId);
      if (error) throw error;
      setReportsList((prev) => prev.filter((r) => r.id !== item.id));
      if (selectedIncident?.id === item.id) setSelectedIncident(null);
      showToast('Mensaje ofensivo eliminado del chat público.', 'success', 'Chat Moderado');
    } catch (err) {
      console.error(err);
      showToast('No se pudo eliminar el mensaje en Supabase.', 'error', 'Error');
    } finally {
      setProcessingId(null);
    }
  };

  const openItems = reportsList.filter((r) => !isResolved(r));
  const counts = {
    open: openItems.length,
    chat: openItems.filter((r) => r.category === 'chat' || r.category === 'db_report').length,
    ride: openItems.filter((r) => r.category === 'ride').length,
    order: openItems.filter((r) => r.category === 'order').length,
    resolved: reportsList.filter((r) => isResolved(r)).length
  };

  const filteredReports = reportsList.filter((item) => {
    const res = isResolved(item);
    if (typeFilter === 'resolved') {
      if (!res) return false;
    } else if (typeFilter === 'all') {
      if (res) return false;
    } else if (typeFilter === 'chat') {
      if (res || (item.category !== 'chat' && item.category !== 'db_report')) return false;
    } else {
      if (res || item.category !== typeFilter) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.actor || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const categoryBadge = (cat) => {
    if (cat === 'chat') return { label: 'Chat Público', color: '#f43f5e' };
    if (cat === 'db_report') return { label: 'Denuncia', color: '#ef4444' };
    if (cat === 'ride') return { label: 'Viaje', color: '#38bdf8' };
    return { label: 'Pedido', color: '#f59e0b' };
  };

  return (
    <>
      {/* KPI CARDS */}
      <section className="md-kpi-grid">
        <div className="md-kpi-card" style={{ '--kpi-accent': '#f43f5e' }} onClick={() => setTypeFilter('all')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#fb7185' }}>🚩</div>
            <span className={`md-kpi-trend ${counts.open > 0 ? 'red' : 'green'}`}>
              {counts.open > 0 ? 'Activos' : 'Sin alertas'}
            </span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.open}</h3>
            <div className="md-kpi-label">Incidencias Abiertas</div>
            <div className="md-kpi-meta">Denuncias, chat y cancelaciones</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#ef4444' }} onClick={() => setTypeFilter('chat')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>⚠️</div>
            <span className="md-kpi-trend red">Prioridad Alta</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.chat}</h3>
            <div className="md-kpi-label">Denuncias y Chat Ofensivo</div>
            <div className="md-kpi-meta">Alertas de moderación de comunidad</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#38bdf8' }} onClick={() => setTypeFilter('ride')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>🚗</div>
            <span className="md-kpi-trend cyan">Movilidad</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.ride}</h3>
            <div className="md-kpi-label">Viajes Cancelados</div>
            <div className="md-kpi-meta">Incidencias de servicio</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#22c55e' }} onClick={() => setTypeFilter('resolved')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>✅</div>
            <span className="md-kpi-trend green">Auditados</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.resolved}</h3>
            <div className="md-kpi-label">Casos Resueltos</div>
            <div className="md-kpi-meta">Incidencias gestionadas</div>
          </div>
        </div>
      </section>

      {/* REPORTS TABLE */}
      <section className="md-card">
        <div className="md-card-header">
          <div>
            <h3 className="md-card-title">Centro de Reportes, Denuncias e Incidencias</h3>
            <p className="md-card-subtitle">Monitoreo en tiempo real de alertas del chat público, denuncias y cancelaciones</p>
          </div>
          <button type="button" className="md-queue-cta" onClick={loadReports}>
            🔄 Actualizar
          </button>
        </div>

        <div className="history-filter-bar" style={{ marginBottom: 0 }}>
          <div className="filter-item search">
            <label>Buscar incidencia</label>
            <input
              type="text"
              placeholder="Buscar por usuario, descripción o tipo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-item">
            <label>Categoría</label>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">Todas las abiertas ({counts.open})</option>
              <option value="chat">Denuncias & Chat ({counts.chat})</option>
              <option value="ride">Viajes Cancelados ({counts.ride})</option>
              <option value="order">Pedidos Cancelados ({counts.order})</option>
              <option value="resolved">Resueltas ({counts.resolved})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
            Analizando reportes e incidencias en tiempo real...
          </div>
        ) : filteredReports.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
            <span style={{ fontSize: '2.4rem', display: 'block', marginBottom: '0.5rem' }}>✅</span>
            <h4 style={{ margin: '0 0 0.35rem 0', color: '#ffffff' }}>Sin incidencias pendientes en esta categoría</h4>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
              La plataforma se encuentra limpia. Cualquier denuncia o alerta ofensiva aparecerá aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="master-users-table">
              <thead>
                <tr>
                  <th>TIPO</th>
                  <th>INCIDENCIA</th>
                  <th>USUARIO / ORIGEN</th>
                  <th>FECHA</th>
                  <th>ACCIONES</th>
                </tr>
              </thead>
              <tbody>
                {filteredReports.map((item) => {
                  const badge = categoryBadge(item.category);
                  const resolved = isResolved(item);
                  return (
                    <tr key={item.id}>
                      <td>
                        <span
                          className="role-badge"
                          style={{
                            background: `${badge.color}22`,
                            color: badge.color,
                            border: `1px solid ${badge.color}55`
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td style={{ maxWidth: '340px' }}>
                        <div className="user-cell-meta">
                          <span className="user-cell-name">{item.title}</span>
                          <span className="user-cell-email" style={{ color: '#cbd5e1' }}>
                            {item.description}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="user-cell-meta">
                          <span className="user-cell-name">{item.actor}</span>
                          {item.actorEmail && <span className="user-cell-email">{item.actorEmail}</span>}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: '#94a3b8' }}>
                        {formatDateTime(item.created_at)}
                      </td>
                      <td>
                        <div className="action-buttons-cell-group">
                          <button
                            type="button"
                            className="action-view-btn"
                            onClick={() => setSelectedIncident(item)}
                          >
                            Detalles
                          </button>
                          {item.category === 'chat' && !resolved && (
                            <button
                              type="button"
                              className="action-delete-btn"
                              disabled={processingId === item.id}
                              onClick={() => handleDeleteOffensiveChat(item)}
                            >
                              🗑️ Borrar Chat
                            </button>
                          )}
                          {!resolved && (
                            <button
                              type="button"
                              className="action-password-btn"
                              onClick={() => handleMarkResolved(item)}
                            >
                              ✓ Resolver
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* INCIDENT DETAIL MODAL */}
      {selectedIncident && (
        <div className="finances-modal-backdrop" onClick={() => setSelectedIncident(null)}>
          <div className="finances-modal-card" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()}>
            <div className="finances-modal-header">
              <h3>🚩 {selectedIncident.title}</h3>
              <button className="close-modal-btn" onClick={() => setSelectedIncident(null)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div style={{ background: '#090d16', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(148,163,184,0.14)' }}>
                <span style={{ fontSize: '0.74rem', color: '#94a3b8', display: 'block', marginBottom: '0.35rem' }}>DETALLE DEL REPORTE</span>
                <p style={{ margin: 0, color: '#f8fafc', fontSize: '0.92rem', lineHeight: 1.55 }}>{selectedIncident.description}</p>
                {selectedIncident.matchedWords?.length > 0 && (
                  <p style={{ margin: '0.6rem 0 0 0', fontSize: '0.78rem', color: '#fca5a5' }}>
                    Palabras detectadas: <strong>{selectedIncident.matchedWords.join(', ')}</strong>
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#94a3b8' }}>
                <span>Origen: <strong style={{ color: '#ffffff' }}>{selectedIncident.actor}</strong></span>
                <span>Fecha: <strong style={{ color: '#ffffff' }}>{formatDateTime(selectedIncident.created_at)}</strong></span>
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
                {selectedIncident.category === 'chat' && !isResolved(selectedIncident) && (
                  <button
                    type="button"
                    className="action-delete-btn"
                    disabled={processingId === selectedIncident.id}
                    onClick={() => handleDeleteOffensiveChat(selectedIncident)}
                  >
                    🗑️ Eliminar Mensaje del Chat
                  </button>
                )}
                {!isResolved(selectedIncident) && (
                  <button
                    type="button"
                    className="md-quick-action-btn"
                    onClick={() => handleMarkResolved(selectedIncident)}
                  >
                    ✓ Marcar como Resuelto
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default EmployeeReports;

