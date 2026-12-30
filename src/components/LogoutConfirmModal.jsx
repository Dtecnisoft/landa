import { useEffect } from 'react';
import '../styles/master-dashboard.css';

function LogoutConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  userName,
  roleLabel,
  loading = false
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const firstName = userName ? String(userName).trim().split(' ')[0] : '';

  return (
    <div
      className="md-logout-modal-backdrop"
      onClick={() => !loading && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-logout-modal-title"
    >
      <div className="md-logout-modal-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="md-logout-modal-close"
          onClick={onClose}
          disabled={loading}
          aria-label="Cerrar diálogo"
        >
          ✕
        </button>

        <div className="md-logout-modal-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </div>

        <h3 id="md-logout-modal-title" className="md-logout-modal-title">
          {firstName ? `¿Ya te vas, ${firstName}?` : '¿Deseas cerrar tu sesión?'}
        </h3>

        <p className="md-logout-modal-desc">
          Tu cuenta{roleLabel ? ` de ${roleLabel}` : ''} y toda tu información en <strong>LANDA</strong> quedarán guardadas de forma segura. Podrás volver a ingresar cuando quieras.
        </p>

        <div className="md-logout-modal-actions">
          <button
            type="button"
            className="md-logout-btn-stay"
            onClick={onClose}
            disabled={loading}
          >
            Seguir aquí
          </button>
          <button
            type="button"
            className="md-logout-btn-confirm"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Cerrando sesión...' : 'Sí, cerrar sesión'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default LogoutConfirmModal;

