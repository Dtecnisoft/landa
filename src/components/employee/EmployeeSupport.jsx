import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/ToastContext';
import { sendPushToSingleUser } from '../../services/broadcastNotificationService';

const STATUS_STORAGE_KEY = 'landa_support_ticket_statuses_v1';
const NOTES_STORAGE_KEY = 'landa_support_ticket_notes_v1';

function loadLocalMap(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}');
  } catch (_) {
    return {};
  }
}

function saveLocalMap(key, map) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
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

const MOTIVO_LABELS = {
  restaurante: { label: 'Aliado Restaurante', color: '#f59e0b' },
  conductor: { label: 'Conductor / Repartidor', color: '#38bdf8' },
  soporte: { label: 'Soporte Técnico', color: '#6366f1' },
  eliminacion: { label: 'Eliminación de Cuenta', color: '#f43f5e' },
  general: { label: 'Consulta General', color: '#22c55e' }
};

function EmployeeSupport() {
  const { showToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_progress' | 'resolved'
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [localStatuses, setLocalStatuses] = useState(() => loadLocalMap(STATUS_STORAGE_KEY));
  const [localNotes, setLocalNotes] = useState(() => loadLocalMap(NOTES_STORAGE_KEY));

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const [contactRes, supportRes] = await Promise.all([
        supabase
          .from('mensajes_contacto')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('support_tickets')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200)
      ]);

      const merged = [];

      if (!contactRes.error && Array.isArray(contactRes.data)) {
        contactRes.data.forEach((row) => {
          merged.push({
            id: `contact-${row.id}`,
            rawId: row.id,
            sourceTable: 'mensajes_contacto',
            name: row.nombre || row.name || 'Usuario Web',
            email: row.email || '',
            phone: row.telefono || row.phone || '',
            motivo: (row.motivo || 'soporte').toLowerCase(),
            message: row.mensaje || row.message || '',
            status: row.status || null,
            created_at: row.created_at
          });
        });
      }

      if (!supportRes.error && Array.isArray(supportRes.data)) {
        supportRes.data.forEach((row) => {
          merged.push({
            id: `ticket-${row.id}`,
            rawId: row.id,
            sourceTable: 'support_tickets',
            name: row.user_name || row.name || row.nombre || 'Usuario App',
            email: row.user_email || row.email || '',
            phone: row.phone || row.telefono || '',
            motivo: (row.category || row.motivo || 'soporte').toLowerCase(),
            message: row.description || row.message || row.mensaje || row.subject || '',
            status: row.status || null,
            created_at: row.created_at
          });
        });
      }

      merged.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setTickets(merged);
    } catch (err) {
      console.error('Error loading support tickets:', err);
      showToast('No se pudieron cargar las solicitudes de soporte.', 'error', 'Error de Carga');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const getTicketStatus = (t) => {
    if (localStatuses[t.id]) return localStatuses[t.id];
    const s = String(t.status || 'pending').toLowerCase();
    if (s === 'resolved' || s === 'closed' || s === 'resuelto') return 'resolved';
    if (s === 'in_progress' || s === 'en_proceso') return 'in_progress';
    return 'pending';
  };

  const handleUpdateStatus = async (ticket, nextStatus) => {
    const updatedMap = { ...localStatuses, [ticket.id]: nextStatus };
    setLocalStatuses(updatedMap);
    saveLocalMap(STATUS_STORAGE_KEY, updatedMap);

    // Attempt to persist in Supabase if table supports status column
    try {
      await supabase
        .from(ticket.sourceTable)
        .update({ status: nextStatus })
        .eq('id', ticket.rawId);
    } catch (_) {}

    const labels = {
      pending: 'Pendiente',
      in_progress: 'En Proceso',
      resolved: 'Resuelto'
    };
    showToast(`Ticket marcado como "${labels[nextStatus]}".`, 'success', 'Estado Actualizado');
  };

  const handleSendReply = async () => {
    if (!selectedTicket || !replyText.trim()) {
      showToast('Escribe una respuesta antes de enviar.', 'warning', 'Respuesta Vacía');
      return;
    }

    setSendingReply(true);
    const cleanReply = replyText.trim();

    try {
      // Save note locally for audit history
      const prevNotes = localNotes[selectedTicket.id] || [];
      const newNote = {
        text: cleanReply,
        date: new Date().toISOString()
      };
      const updatedNotes = {
        ...localNotes,
        [selectedTicket.id]: [newNote, ...prevNotes]
      };
      setLocalNotes(updatedNotes);
      saveLocalMap(NOTES_STORAGE_KEY, updatedNotes);

      // Try sending push notification if user exists in LANDA by email
      let pushSent = false;
      if (selectedTicket.email) {
        try {
          const res = await sendPushToSingleUser(
            { email: selectedTicket.email },
            {
              title: '🎧 Respuesta de Soporte LANDA',
              body: cleanReply,
              extraData: { type: 'support_reply', ticket_id: selectedTicket.rawId }
            }
          );
          pushSent = Boolean(res?.delivered);
        } catch (_) {}
      }

      if (getTicketStatus(selectedTicket) === 'pending') {
        await handleUpdateStatus(selectedTicket, 'in_progress');
      }

      setReplyText('');
      showToast(
        pushSent
          ? 'Respuesta registrada y enviada por notificación push al usuario.'
          : 'Respuesta guardada en el historial del ticket. También puedes enviarla por WhatsApp o correo.',
        'success',
        'Respuesta Registrada'
      );
    } finally {
      setSendingReply(false);
    }
  };

  const counts = {
    total: tickets.length,
    pending: tickets.filter((t) => getTicketStatus(t) === 'pending').length,
    in_progress: tickets.filter((t) => getTicketStatus(t) === 'in_progress').length,
    resolved: tickets.filter((t) => getTicketStatus(t) === 'resolved').length
  };

  const filteredTickets = tickets.filter((t) => {
    const st = getTicketStatus(t);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        (t.name || '').toLowerCase().includes(q) ||
        (t.email || '').toLowerCase().includes(q) ||
        (t.phone || '').toLowerCase().includes(q) ||
        (t.message || '').toLowerCase().includes(q) ||
        (t.motivo || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const buildWhatsAppLink = (ticket, customMsg) => {
    const digits = String(ticket.phone || '').replace(/\D/g, '');
    if (!digits) return null;
    const phone = digits.startsWith('57') ? digits : `57${digits}`;
    const text =
      customMsg ||
      `Hola ${ticket.name}, te saludamos del equipo de Soporte LANDA respecto a tu solicitud: "${(ticket.message || '').slice(0, 80)}".`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  };

  return (
    <>
      {/* KPI CARDS */}
      <section className="md-kpi-grid">
        <div className="md-kpi-card" style={{ '--kpi-accent': '#38bdf8' }} onClick={() => setStatusFilter('all')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>🎧</div>
            <span className="md-kpi-trend cyan">Total</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.total}</h3>
            <div className="md-kpi-label">Solicitudes Recibidas</div>
            <div className="md-kpi-meta">Formulario web y app móvil</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#f59e0b' }} onClick={() => setStatusFilter('pending')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>⏳</div>
            <span className="md-kpi-trend amber">Por atender</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.pending}</h3>
            <div className="md-kpi-label">Tickets Pendientes</div>
            <div className="md-kpi-meta">Esperando primera respuesta</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#6366f1' }} onClick={() => setStatusFilter('in_progress')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}>💬</div>
            <span className="md-kpi-trend cyan">Activos</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.in_progress}</h3>
            <div className="md-kpi-label">En Proceso</div>
            <div className="md-kpi-meta">Casos en seguimiento</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#22c55e' }} onClick={() => setStatusFilter('resolved')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>✅</div>
            <span className="md-kpi-trend green">Completados</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{counts.resolved}</h3>
            <div className="md-kpi-label">Resueltos</div>
            <div className="md-kpi-meta">Solicitudes cerradas</div>
          </div>
        </div>
      </section>

      {/* FILTER BAR & LIST */}
      <section className="md-card">
        <div className="md-card-header">
          <div>
            <h3 className="md-card-title">Bandeja de Soporte y Atención al Cliente</h3>
            <p className="md-card-subtitle">Gestiona solicitudes enviadas por clientes, conductores y restaurantes</p>
          </div>
          <button type="button" className="md-queue-cta" onClick={loadTickets}>
            🔄 Actualizar
          </button>
        </div>

        <div className="history-filter-bar" style={{ marginBottom: 0 }}>
          <div className="filter-item search">
            <label>Buscar solicitud</label>
            <input
              type="text"
              placeholder="Nombre, correo, teléfono, motivo o mensaje..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-item">
            <label>Estado</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">Todos ({counts.total})</option>
              <option value="pending">Pendientes ({counts.pending})</option>
              <option value="in_progress">En Proceso ({counts.in_progress})</option>
              <option value="resolved">Resueltos ({counts.resolved})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
            Cargando solicitudes de soporte desde Supabase...
          </div>
        ) : filteredTickets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
            <span style={{ fontSize: '2.4rem', display: 'block', marginBottom: '0.5rem' }}>🎧</span>
            <h4 style={{ margin: '0 0 0.35rem 0', color: '#ffffff' }}>No hay solicitudes de soporte en esta vista</h4>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
              Las nuevas consultas enviadas desde el formulario de Contacto y Soporte aparecerán aquí en tiempo real.
            </p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="master-users-table">
              <thead>
                <tr>
                  <th>SOLICITANTE</th>
                  <th>MOTIVO</th>
                  <th>MENSAJE</th>
                  <th>FECHA</th>
                  <th>ESTADO</th>
                  <th>ACCIONES</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((ticket) => {
                  const st = getTicketStatus(ticket);
                  const motivoInfo = MOTIVO_LABELS[ticket.motivo] || { label: ticket.motivo || 'Soporte', color: '#6366f1' };
                  return (
                    <tr key={ticket.id}>
                      <td>
                        <div className="user-cell-meta">
                          <span className="user-cell-name">{ticket.name}</span>
                          <span className="user-cell-email">{ticket.email || 'Sin correo'}</span>
                          {ticket.phone && <span className="user-cell-email">📞 {ticket.phone}</span>}
                        </div>
                      </td>
                      <td>
                        <span
                          className="role-badge"
                          style={{
                            background: `${motivoInfo.color}22`,
                            color: motivoInfo.color,
                            border: `1px solid ${motivoInfo.color}55`
                          }}
                        >
                          {motivoInfo.label}
                        </span>
                      </td>
                      <td style={{ maxWidth: '300px' }}>
                        <span style={{ fontSize: '0.84rem', color: '#cbd5e1', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {ticket.message || '—'}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: '#94a3b8' }}>
                        {formatDateTime(ticket.created_at)}
                      </td>
                      <td>
                        <span className={`status-pill ${st === 'resolved' ? 'green' : 'pending'}`}>
                          • {st === 'resolved' ? 'Resuelto' : st === 'in_progress' ? 'En Proceso' : 'Pendiente'}
                        </span>
                      </td>
                      <td>
                        <div className="action-buttons-cell-group">
                          <button
                            type="button"
                            className="action-view-btn"
                            onClick={() => {
                              setSelectedTicket(ticket);
                              setReplyText('');
                            }}
                          >
                            Gestionar
                          </button>
                          {st !== 'resolved' && (
                            <button
                              type="button"
                              className="action-password-btn"
                              onClick={() => handleUpdateStatus(ticket, 'resolved')}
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

      {/* TICKET DETAIL & RESPONSE MODAL */}
      {selectedTicket && (
        <div className="finances-modal-backdrop" onClick={() => setSelectedTicket(null)}>
          <div className="finances-modal-card" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
            <div className="finances-modal-header">
              <h3>🎧 Gestión de Ticket — {selectedTicket.name}</h3>
              <button className="close-modal-btn" onClick={() => setSelectedTicket(null)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: '#090d16', padding: '0.9rem 1rem', borderRadius: '12px', border: '1px solid rgba(148,163,184,0.14)' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>CORREO</span>
                  <strong style={{ fontSize: '0.86rem', color: '#ffffff' }}>{selectedTicket.email || 'No registrado'}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>TELÉFONO</span>
                  <strong style={{ fontSize: '0.86rem', color: '#ffffff' }}>{selectedTicket.phone || 'No registrado'}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>MOTIVO</span>
                  <strong style={{ fontSize: '0.86rem', color: '#818cf8' }}>{(MOTIVO_LABELS[selectedTicket.motivo]?.label) || selectedTicket.motivo}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>FECHA</span>
                  <strong style={{ fontSize: '0.86rem', color: '#cbd5e1' }}>{formatDateTime(selectedTicket.created_at)}</strong>
                </div>
              </div>

              <div style={{ background: '#0f172a', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(148,163,184,0.14)' }}>
                <span style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>MENSAJE DEL USUARIO</span>
                <p style={{ margin: 0, color: '#f1f5f9', fontSize: '0.9rem', lineHeight: 1.55 }}>{selectedTicket.message}</p>
              </div>

              {/* Estado */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 600 }}>Estado:</span>
                {['pending', 'in_progress', 'resolved'].map((stKey) => {
                  const active = getTicketStatus(selectedTicket) === stKey;
                  const label = stKey === 'pending' ? 'Pendiente' : stKey === 'in_progress' ? 'En Proceso' : 'Resuelto';
                  return (
                    <button
                      key={stKey}
                      type="button"
                      className={`chip-btn ${active ? 'active' : ''}`}
                      onClick={() => handleUpdateStatus(selectedTicket, stKey)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Respuesta / Nota */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '0.4rem' }}>
                  Responder o registrar nota de atención
                </label>
                <textarea
                  rows="3"
                  placeholder="Escribe la respuesta para el usuario (se guardará en el historial y se intentará enviar por Push si tiene app)..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  style={{ width: '100%', padding: '0.75rem 0.9rem', borderRadius: '10px', background: '#090d16', border: '1px solid rgba(148,163,184,0.2)', color: '#ffffff', fontSize: '0.88rem', resize: 'vertical' }}
                />
              </div>

              {/* Canales de contacto */}
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {buildWhatsAppLink(selectedTicket, replyText.trim()) && (
                    <a
                      href={buildWhatsAppLink(selectedTicket, replyText.trim())}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="md-queue-cta"
                      style={{ background: 'rgba(34, 197, 94, 0.16)', borderColor: 'rgba(34, 197, 94, 0.4)', color: '#4ade80' }}
                    >
                      💬 WhatsApp
                    </a>
                  )}
                  {selectedTicket.email && (
                    <a
                      href={`mailto:${selectedTicket.email}?subject=${encodeURIComponent('Respuesta Soporte LANDA')}&body=${encodeURIComponent(replyText || `Hola ${selectedTicket.name}, `)}`}
                      className="md-queue-cta"
                    >
                      ✉️ Correo
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  className="md-quick-action-btn"
                  onClick={handleSendReply}
                  disabled={sendingReply}
                >
                  {sendingReply ? 'Enviando...' : '💾 Guardar y Enviar Respuesta'}
                </button>
              </div>

              {/* Historial de notas */}
              {(localNotes[selectedTicket.id] || []).length > 0 && (
                <div style={{ borderTop: '1px solid rgba(148,163,184,0.14)', paddingTop: '0.75rem' }}>
                  <span style={{ fontSize: '0.76rem', color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: '0.45rem' }}>
                    HISTORIAL DE RESPUESTAS ({localNotes[selectedTicket.id].length})
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '140px', overflowY: 'auto' }}>
                    {localNotes[selectedTicket.id].map((n, idx) => (
                      <div key={idx} style={{ background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '8px', padding: '0.55rem 0.75rem' }}>
                        <p style={{ margin: '0 0 0.2rem 0', fontSize: '0.84rem', color: '#f1f5f9' }}>{n.text}</p>
                        <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{formatDateTime(n.date)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default EmployeeSupport;

