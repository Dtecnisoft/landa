import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../supabaseClient';
import { useToast } from '../../context/ToastContext';
import { sendPushToSingleUser } from '../../services/broadcastNotificationService';
import { uploadToCloudinary } from '../../services/cloudinaryService';

function formatCOP(val) {
  const num = Number(val) || 0;
  return `$${num.toLocaleString('es-CO')}`;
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

function getProviderLabel(provider, bankName) {
  const map = {
    nequi: 'Nequi',
    daviplata: 'Daviplata',
    bancolombia: 'Bancolombia',
    bre_b: 'Bre-B (Llave)',
    bank: bankName ? `Banco (${bankName})` : 'Cuenta Bancaria'
  };
  return map[provider] || provider || 'Billetera';
}

function getProductMainImage(images) {
  if (!images) return null;
  if (Array.isArray(images) && images.length > 0) {
    const first = images[0];
    return typeof first === 'string' ? first : first?.url || first?.uri || null;
  }
  if (typeof images === 'string') {
    try {
      const parsed = JSON.parse(images);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return typeof parsed[0] === 'string' ? parsed[0] : parsed[0]?.url || null;
      }
    } catch (_) {
      return images;
    }
  }
  return null;
}

const PRODUCT_STATUS = {
  active: { label: 'Activo', color: '#4ade80', bg: 'rgba(34, 197, 94, 0.16)' },
  pending_review: { label: 'Por Revisar', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.18)' },
  paused: { label: 'Pausado', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.16)' },
  sold_out: { label: 'Agotado', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  rejected: { label: 'Rechazado', color: '#f87171', bg: 'rgba(239, 68, 68, 0.16)' }
};

const ORDER_STATUS = {
  pending_payment: { label: 'Pago Pendiente', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.16)' },
  paid: { label: 'En Custodia', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.16)' },
  shipped: { label: 'Enviado', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  delivered: { label: 'Entregado', color: '#4ade80', bg: 'rgba(34, 197, 94, 0.16)' },
  disputed: { label: 'En Disputa', color: '#f87171', bg: 'rgba(239, 68, 68, 0.18)' },
  cancelled: { label: 'Cancelado', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.16)' },
  refunded: { label: 'Reembolsado', color: '#c084fc', bg: 'rgba(168, 85, 247, 0.16)' }
};

const PAYOUT_STATUS = {
  pending: { label: 'Pendiente', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.18)' },
  processing: { label: 'En Proceso', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  completed: { label: 'Consignado', color: '#4ade80', bg: 'rgba(34, 197, 94, 0.18)' },
  rejected: { label: 'Rechazado', color: '#f87171', bg: 'rgba(239, 68, 68, 0.16)' }
};

const CATEGORY_LABELS = {
  tecnologia: 'Tecnología',
  moda: 'Moda',
  hogar: 'Hogar',
  vehiculos: 'Vehículos',
  deportes: 'Deportes',
  belleza: 'Belleza',
  otros: 'Otros'
};

function AdminCommerce() {
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState('products'); // 'products' | 'orders' | 'payouts' | 'wallets' | 'reports'
  const [loading, setLoading] = useState(true);
  const [currentMaster, setCurrentMaster] = useState(null);

  // Core datasets
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [reports, setReports] = useState([]);
  const [checkouts, setCheckouts] = useState([]);
  const [savedCountsMap, setSavedCountsMap] = useState({});
  const [usersMap, setUsersMap] = useState({});

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [productCatFilter, setProductCatFilter] = useState('all');
  const [productStatusFilter, setProductStatusFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState('all');
  const [reportStatusFilter, setReportStatusFilter] = useState('all');

  // Modals
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedProductImgIdx, setSelectedProductImgIdx] = useState(0);
  const [moderationReason, setModerationReason] = useState('');
  const [busyProduct, setBusyProduct] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [busyOrder, setBusyOrder] = useState(false);

  const [selectedPayout, setSelectedPayout] = useState(null);
  const [payoutActionStatus, setPayoutActionStatus] = useState('completed');
  const [transferRefInput, setTransferRefInput] = useState('');
  const [receiptUrlInput, setReceiptUrlInput] = useState('');
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [busyPayout, setBusyPayout] = useState(false);
  const receiptFileRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('landa_user');
      if (saved) setCurrentMaster(JSON.parse(saved));
    } catch (_) {}
  }, []);

  const loadCommerceData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        productsRes,
        ordersRes,
        payoutsRes,
        walletsRes,
        reportsRes,
        checkoutsRes,
        savedRes
      ] = await Promise.all([
        supabase.from('commerce_products').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('commerce_orders').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('commerce_payout_requests').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('commerce_payout_accounts').select('*').order('updated_at', { ascending: false }).limit(200),
        supabase.from('commerce_product_reports').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('commerce_checkout_intents').select('*').order('created_at', { ascending: false }).limit(150),
        supabase.from('commerce_saved_products').select('product_id').limit(1000)
      ]);

      const prodData = productsRes.data || [];
      const ordData = ordersRes.data || [];
      const payData = payoutsRes.data || [];
      const walData = walletsRes.data || [];
      const repData = reportsRes.data || [];
      const chkData = checkoutsRes.data || [];
      const savData = savedRes.data || [];

      setProducts(prodData);
      setOrders(ordData);
      setPayouts(payData);
      setWallets(walData);
      setReports(repData);
      setCheckouts(chkData);

      // Compute saved counts per product
      const sMap = {};
      savData.forEach((row) => {
        if (row.product_id) sMap[row.product_id] = (sMap[row.product_id] || 0) + 1;
      });
      setSavedCountsMap(sMap);

      // Collect unique user IDs to enrich seller/buyer/reporter names
      const idSet = new Set();
      prodData.forEach((p) => p.seller_id && idSet.add(p.seller_id));
      ordData.forEach((o) => {
        if (o.buyer_id) idSet.add(o.buyer_id);
        if (o.seller_id) idSet.add(o.seller_id);
      });
      payData.forEach((p) => {
        if (p.seller_id) idSet.add(p.seller_id);
        if (p.processed_by) idSet.add(p.processed_by);
      });
      walData.forEach((w) => w.user_id && idSet.add(w.user_id));
      repData.forEach((r) => r.reporter_id && idSet.add(r.reporter_id));
      chkData.forEach((c) => c.buyer_id && idSet.add(c.buyer_id));

      const ids = Array.from(idSet);
      if (ids.length > 0) {
        const { data: uRows } = await supabase
          .from('users')
          .select('id, name, last_name, email, phone, city, avatar')
          .in('id', ids);

        const uMap = {};
        (uRows || []).forEach((u) => {
          uMap[u.id] = {
            ...u,
            fullName: `${u.name || ''} ${u.last_name || ''}`.trim() || u.email?.split('@')[0] || 'Usuario Landa'
          };
        });
        setUsersMap(uMap);
      }
    } catch (err) {
      console.error('Error loading Commerce Landa data:', err);
      showToast('Error al cargar información de Comercio Landa.', 'error', 'Error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCommerceData();

    const ch = supabase
      .channel('master-commerce-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_products' }, () => loadCommerceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_orders' }, () => loadCommerceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_payout_requests' }, () => loadCommerceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_payout_accounts' }, () => loadCommerceData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commerce_product_reports' }, () => loadCommerceData())
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadCommerceData]);

  const getUserName = (uid) => usersMap[uid]?.fullName || (uid ? `Usuario #${String(uid).slice(-6)}` : '—');
  const getUserEmail = (uid) => usersMap[uid]?.email || '';

  const productById = Object.fromEntries(products.map((p) => [p.id, p]));

  // KPIs
  const validOrders = orders.filter((o) => !['cancelled', 'refunded', 'pending_payment'].includes(o.status));
  const totalSalesVolume = validOrders.reduce((sum, o) => sum + (Number(o.total_cop) || 0), 0);
  const totalLandaCommissions = validOrders.reduce((sum, o) => sum + (Number(o.landa_commission_cop) || 0), 0);
  const totalWompiFees = validOrders.reduce((sum, o) => sum + (Number(o.wompi_fee_cop) || 0), 0);
  const totalEscrowBalance = wallets.reduce((sum, w) => sum + (Number(w.escrow_balance) || 0), 0);
  const totalAvailableBalance = wallets.reduce((sum, w) => sum + (Number(w.available_balance) || 0), 0);
  const pendingPayouts = payouts.filter((p) => p.status === 'pending' || p.status === 'processing');
  const pendingPayoutsSum = pendingPayouts.reduce((sum, p) => sum + (Number(p.amount_cop) || 0), 0);
  const pendingReviewProducts = products.filter((p) => p.status === 'pending_review').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  // -------------------------------------------------------------
  // PRODUCT MODERATION ACTIONS
  // -------------------------------------------------------------
  const handleModerateProduct = async (product, nextStatus, reason = '') => {
    setBusyProduct(true);
    try {
      const updatePayload = {
        status: nextStatus,
        moderation_reason: nextStatus === 'rejected' ? (reason.trim() || 'Incumple políticas de Comercio Landa') : null,
        updated_at: new Date().toISOString()
      };
      const { error } = await supabase
        .from('commerce_products')
        .update(updatePayload)
        .eq('id', product.id);
      if (error) throw error;

      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...updatePayload } : p)));
      if (selectedProduct?.id === product.id) {
        setSelectedProduct((prev) => (prev ? { ...prev, ...updatePayload } : null));
      }

      // Notify seller
      const seller = usersMap[product.seller_id];
      if (seller) {
        const titleMap = {
          active: '✅ Producto aprobado en Comercio Landa',
          paused: '⏸️ Producto pausado por administración',
          rejected: '❌ Producto rechazado en Comercio Landa'
        };
        const bodyMap = {
          active: `Tu producto "${product.title}" ya está visible y activo en Comercio Landa.`,
          paused: `Tu producto "${product.title}" fue pausado temporalmente por el equipo Master.`,
          rejected: `Tu producto "${product.title}" fue rechazado. Motivo: ${updatePayload.moderation_reason}`
        };
        sendPushToSingleUser(
          { id: product.seller_id, email: seller.email },
          { title: titleMap[nextStatus] || 'Actualización de producto', body: bodyMap[nextStatus] || '' }
        ).catch(() => {});
      }

      showToast(`Producto actualizado a "${PRODUCT_STATUS[nextStatus]?.label || nextStatus}".`, 'success', 'Moderación Aplicada');
    } catch (err) {
      console.error('Error moderating product:', err);
      showToast('No se pudo actualizar el estado del producto.', 'error', 'Error');
    } finally {
      setBusyProduct(false);
    }
  };

  // -------------------------------------------------------------
  // ORDER DISPUTE / STATUS UPDATE
  // -------------------------------------------------------------
  const handleUpdateOrderStatus = async (order, nextStatus) => {
    setBusyOrder(true);
    try {
      const payload = {
        status: nextStatus,
        updated_at: new Date().toISOString(),
        ...(nextStatus === 'delivered' ? { delivered_at: new Date().toISOString() } : {})
      };
      const { error } = await supabase.from('commerce_orders').update(payload).eq('id', order.id);
      if (error) throw error;

      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...payload } : o)));
      setSelectedOrder((prev) => (prev ? { ...prev, ...payload } : null));
      showToast(`Pedido actualizado a "${ORDER_STATUS[nextStatus]?.label || nextStatus}".`, 'success', 'Pedido Actualizado');
    } catch (err) {
      console.error('Error updating order status:', err);
      showToast('No se pudo actualizar el pedido.', 'error', 'Error');
    } finally {
      setBusyOrder(false);
    }
  };

  // -------------------------------------------------------------
  // PAYOUT PROCESSING (TREASURY)
  // -------------------------------------------------------------
  const openPayoutModal = (req) => {
    setSelectedPayout(req);
    setPayoutActionStatus(req.status === 'pending' ? 'completed' : req.status);
    setTransferRefInput(req.transfer_reference || '');
    setReceiptUrlInput(req.receipt_url || '');
    setAdminNotesInput(req.admin_notes || '');
  };

  const handleReceiptFileUpload = async (file) => {
    if (!file) return;
    setUploadingReceipt(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      setReceiptUrlInput(url);
      showToast('Comprobante subido correctamente.', 'success', 'Comprobante Listo');
    } catch (err) {
      console.error('Receipt upload error:', err);
      showToast('Error al subir el comprobante.', 'error', 'Error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleProcessPayout = async () => {
    if (!selectedPayout) return;
    if (payoutActionStatus === 'completed' && !transferRefInput.trim()) {
      showToast('Ingresa la referencia bancaria de la consignación.', 'warning', 'Referencia Requerida');
      return;
    }

    setBusyPayout(true);
    const prevStatus = selectedPayout.status;
    const amount = Number(selectedPayout.amount_cop) || 0;

    try {
      const updatePayload = {
        status: payoutActionStatus,
        transfer_reference: transferRefInput.trim() || null,
        receipt_url: receiptUrlInput.trim() || null,
        admin_notes: adminNotesInput.trim() || null,
        processed_by: currentMaster?.id || null,
        processed_at: ['completed', 'rejected'].includes(payoutActionStatus) ? new Date().toISOString() : null
      };

      const { error } = await supabase
        .from('commerce_payout_requests')
        .update(updatePayload)
        .eq('id', selectedPayout.id);

      if (error) throw error;

      // Sync seller wallet balances when transitioning from pending/processing to completed or rejected
      if (['pending', 'processing'].includes(prevStatus) && ['completed', 'rejected'].includes(payoutActionStatus)) {
        const { data: acc } = await supabase
          .from('commerce_payout_accounts')
          .select('available_balance, pending_payout_balance')
          .eq('user_id', selectedPayout.seller_id)
          .maybeSingle();

        if (acc) {
          const nextPending = Math.max(0, (Number(acc.pending_payout_balance) || 0) - amount);
          const nextAvailable =
            payoutActionStatus === 'rejected'
              ? (Number(acc.available_balance) || 0) + amount
              : Number(acc.available_balance) || 0;

          await supabase
            .from('commerce_payout_accounts')
            .update({
              pending_payout_balance: nextPending,
              available_balance: nextAvailable,
              updated_at: new Date().toISOString()
            })
            .eq('user_id', selectedPayout.seller_id);
        }
      }

      // Notify seller via Push
      const seller = usersMap[selectedPayout.seller_id];
      if (seller && ['processing', 'completed', 'rejected'].includes(payoutActionStatus)) {
        const notifTitle =
          payoutActionStatus === 'completed'
            ? '💸 ¡Consignación Realizada!'
            : payoutActionStatus === 'rejected'
              ? '⚠️ Consignación Rechazada'
              : '⏳ Consignación en Proceso';
        const notifBody =
          payoutActionStatus === 'completed'
            ? `Landa consignó ${formatCOP(amount)} a tu ${getProviderLabel(selectedPayout.wallet_provider, selectedPayout.bank_name)} (${selectedPayout.account_number}). Ref: ${transferRefInput.trim()}.`
            : payoutActionStatus === 'rejected'
              ? `Tu solicitud de ${formatCOP(amount)} fue rechazada y el saldo regresó a Disponible. ${adminNotesInput.trim()}`
              : `Tu solicitud de consignación por ${formatCOP(amount)} está siendo procesada por tesorería LANDA.`;

        sendPushToSingleUser(
          { id: selectedPayout.seller_id, email: seller.email },
          { title: notifTitle, body: notifBody, extraData: { type: 'commerce_payout', payout_id: selectedPayout.id } }
        ).catch(() => {});
      }

      showToast(
        `Consignación actualizada a "${PAYOUT_STATUS[payoutActionStatus]?.label}".`,
        'success',
        'Tesorería Actualizada'
      );
      setSelectedPayout(null);
      loadCommerceData();
    } catch (err) {
      console.error('Error processing payout:', err);
      showToast(`No se pudo procesar la consignación: ${err.message || ''}`, 'error', 'Error');
    } finally {
      setBusyPayout(false);
    }
  };

  // -------------------------------------------------------------
  // PRODUCT REPORTS ACTIONS
  // -------------------------------------------------------------
  const handleUpdateReportStatus = async (report, nextStatus) => {
    try {
      const { error } = await supabase
        .from('commerce_product_reports')
        .update({ status: nextStatus })
        .eq('id', report.id);
      if (error) throw error;
      setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, status: nextStatus } : r)));
      showToast(`Denuncia marcada como "${nextStatus === 'reviewed' ? 'Revisada' : 'Descartada'}".`, 'success', 'Reporte Actualizado');
    } catch (err) {
      console.error('Error updating report:', err);
      showToast('No se pudo actualizar la denuncia.', 'error', 'Error');
    }
  };

  // -------------------------------------------------------------
  // FILTERED LISTS
  // -------------------------------------------------------------
  const q = searchQuery.toLowerCase().trim();

  const filteredProducts = products.filter((p) => {
    if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
    if (productStatusFilter !== 'all' && p.status !== productStatusFilter) return false;
    if (q) {
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q) ||
        getUserName(p.seller_id).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
    if (q) {
      return (
        (o.product_title || '').toLowerCase().includes(q) ||
        (o.delivery_code || '').toLowerCase().includes(q) ||
        (o.wompi_reference || '').toLowerCase().includes(q) ||
        getUserName(o.buyer_id).toLowerCase().includes(q) ||
        getUserName(o.seller_id).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredPayouts = payouts.filter((p) => {
    if (payoutStatusFilter !== 'all' && p.status !== payoutStatusFilter) return false;
    if (q) {
      return (
        (p.holder_name || '').toLowerCase().includes(q) ||
        (p.holder_document || '').toLowerCase().includes(q) ||
        (p.account_number || '').toLowerCase().includes(q) ||
        (p.transfer_reference || '').toLowerCase().includes(q) ||
        getUserName(p.seller_id).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredWallets = wallets.filter((w) => {
    if (!q) return true;
    return (
      (w.holder_name || '').toLowerCase().includes(q) ||
      (w.holder_document || '').toLowerCase().includes(q) ||
      (w.account_number || '').toLowerCase().includes(q) ||
      getUserName(w.user_id).toLowerCase().includes(q)
    );
  });

  const filteredReports = reports.filter((r) => {
    if (reportStatusFilter !== 'all' && r.status !== reportStatusFilter) return false;
    if (q) {
      const prod = productById[r.product_id];
      return (
        (r.reason || '').toLowerCase().includes(q) ||
        (r.details || '').toLowerCase().includes(q) ||
        (prod?.title || '').toLowerCase().includes(q) ||
        getUserName(r.reporter_id).toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <>
      {/* TOP WELCOME STRIP */}
      <section
        className="md-overview-welcome"
        style={{
          background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(15, 23, 42, 0.96) 58%, rgba(99, 102, 241, 0.16) 100%)',
          borderColor: 'rgba(52, 211, 153, 0.3)'
        }}
      >
        <div>
          <h2 className="md-welcome-title">Comercio Landa — Consola Master</h2>
          <p className="md-welcome-sub">
            Supervisión en tiempo real del Marketplace: productos, custodia Wompi, consignaciones a vendedores y denuncias.
          </p>
        </div>
        <div className="md-welcome-pills">
          <span className="md-date-pill" style={{ color: '#4ade80', borderColor: 'rgba(34, 197, 94, 0.28)' }}>
            ● Realtime Activo
          </span>
          <button type="button" className="md-queue-cta" onClick={loadCommerceData}>
            🔄 Sincronizar
          </button>
        </div>
      </section>

      {/* 4 EXECUTIVE KPI CARDS */}
      <section className="md-kpi-grid">
        <div className="md-kpi-card" style={{ '--kpi-accent': '#22c55e' }} onClick={() => setSubTab('orders')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>🛍️</div>
            <span className="md-kpi-trend green">{orders.length} órdenes</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{formatCOP(totalSalesVolume)}</h3>
            <div className="md-kpi-label">Volumen de Ventas</div>
            <div className="md-kpi-meta">Comercio Landa (Wompi)</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#6366f1' }} onClick={() => setSubTab('orders')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(99, 102, 241, 0.16)', color: '#818cf8' }}>💰</div>
            <span className="md-kpi-trend cyan">Wompi: {formatCOP(totalWompiFees)}</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{formatCOP(totalLandaCommissions)}</h3>
            <div className="md-kpi-label">Comisiones LANDA</div>
            <div className="md-kpi-meta">Ingreso neto plataforma</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': '#fbbf24' }} onClick={() => setSubTab('wallets')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24' }}>🔐</div>
            <span className="md-kpi-trend amber">Disp: {formatCOP(totalAvailableBalance)}</span>
          </div>
          <div>
            <h3 className="md-kpi-value">{formatCOP(totalEscrowBalance)}</h3>
            <div className="md-kpi-label">Fondos en Custodia</div>
            <div className="md-kpi-meta">{wallets.length} billeteras de vendedores</div>
          </div>
        </div>

        <div className="md-kpi-card" style={{ '--kpi-accent': pendingPayouts.length > 0 ? '#f43f5e' : '#38bdf8' }} onClick={() => setSubTab('payouts')}>
          <div className="md-kpi-top">
            <div className="md-kpi-icon" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#fb7185' }}>💸</div>
            <span className={`md-kpi-trend ${pendingPayouts.length > 0 ? 'red' : 'green'}`}>
              {pendingPayouts.length} pendientes
            </span>
          </div>
          <div>
            <h3 className="md-kpi-value">{formatCOP(pendingPayoutsSum)}</h3>
            <div className="md-kpi-label">Consignaciones por Pagar</div>
            <div className="md-kpi-meta">Solicitudes activas de retiro</div>
          </div>
        </div>
      </section>

      {/* SUB-TABS NAVIGATION */}
      <div className="master-tabs-bar" style={{ paddingTop: 0 }}>
        <button
          type="button"
          className={`master-tab-btn ${subTab === 'products' ? 'active' : ''}`}
          onClick={() => setSubTab('products')}
        >
          <span>📦 Productos</span>
          <span className="tab-pill">{products.length}</span>
          {pendingReviewProducts > 0 && (
            <span className="tab-pill" style={{ background: '#f59e0b', color: '#0f172a' }}>
              {pendingReviewProducts} rev
            </span>
          )}
        </button>

        <button
          type="button"
          className={`master-tab-btn ${subTab === 'orders' ? 'active' : ''}`}
          onClick={() => setSubTab('orders')}
        >
          <span>🧾 Pedidos & Custodia</span>
          <span className="tab-pill">{orders.length}</span>
        </button>

        <button
          type="button"
          className={`master-tab-btn ${subTab === 'payouts' ? 'active' : ''}`}
          onClick={() => setSubTab('payouts')}
        >
          <span>💸 Consignaciones</span>
          <span
            className="tab-pill"
            style={pendingPayouts.length > 0 ? { background: '#ef4444', color: '#ffffff' } : undefined}
          >
            {pendingPayouts.length > 0 ? `${pendingPayouts.length} pend` : payouts.length}
          </span>
        </button>

        <button
          type="button"
          className={`master-tab-btn ${subTab === 'wallets' ? 'active' : ''}`}
          onClick={() => setSubTab('wallets')}
        >
          <span>🏦 Billeteras Vendedores</span>
          <span className="tab-pill">{wallets.length}</span>
        </button>

        <button
          type="button"
          className={`master-tab-btn ${subTab === 'reports' ? 'active' : ''}`}
          onClick={() => setSubTab('reports')}
        >
          <span>🚩 Denuncias & Checkouts</span>
          <span
            className="tab-pill"
            style={openReportsCount > 0 ? { background: '#ef4444', color: '#ffffff' } : undefined}
          >
            {openReportsCount > 0 ? `${openReportsCount} abiertas` : reports.length}
          </span>
        </button>
      </div>

      {/* MAIN CARD CONTENT BY SUBTAB */}
      <section className="md-card">
        {/* GLOBAL SEARCH + SUBTAB FILTERS */}
        <div className="history-filter-bar" style={{ marginBottom: 0 }}>
          <div className="filter-item search">
            <label>Buscar en {subTab === 'products' ? 'Productos' : subTab === 'orders' ? 'Pedidos' : subTab === 'payouts' ? 'Consignaciones' : subTab === 'wallets' ? 'Billeteras' : 'Denuncias'}</label>
            <input
              type="text"
              placeholder="Buscar por nombre, vendedor, comprador, código, cuenta o referencia..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {subTab === 'products' && (
            <>
              <div className="filter-item">
                <label>Categoría</label>
                <select value={productCatFilter} onChange={(e) => setProductCatFilter(e.target.value)}>
                  <option value="all">Todas</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
              <div className="filter-item">
                <label>Estado</label>
                <select value={productStatusFilter} onChange={(e) => setProductStatusFilter(e.target.value)}>
                  <option value="all">Todos</option>
                  {Object.entries(PRODUCT_STATUS).map(([k, st]) => (
                    <option key={k} value={k}>{st.label}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          {subTab === 'orders' && (
            <div className="filter-item">
              <label>Estado Pedido</label>
              <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)}>
                <option value="all">Todos</option>
                {Object.entries(ORDER_STATUS).map(([k, st]) => (
                  <option key={k} value={k}>{st.label}</option>
                ))}
              </select>
            </div>
          )}

          {subTab === 'payouts' && (
            <div className="filter-item">
              <label>Estado Consignación</label>
              <select value={payoutStatusFilter} onChange={(e) => setPayoutStatusFilter(e.target.value)}>
                <option value="all">Todos</option>
                {Object.entries(PAYOUT_STATUS).map(([k, st]) => (
                  <option key={k} value={k}>{st.label}</option>
                ))}
              </select>
            </div>
          )}

          {subTab === 'reports' && (
            <div className="filter-item">
              <label>Estado Denuncia</label>
              <select value={reportStatusFilter} onChange={(e) => setReportStatusFilter(e.target.value)}>
                <option value="all">Todas</option>
                <option value="open">Abiertas</option>
                <option value="reviewed">Revisadas</option>
                <option value="dismissed">Descartadas</option>
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
            Cargando datos en tiempo real de Comercio Landa...
          </div>
        ) : subTab === 'products' ? (
          /* ================= TAB 1: PRODUCTOS ================= */
          filteredProducts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
              No se encontraron productos en Comercio Landa con los filtros actuales.
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="master-users-table">
                <thead>
                  <tr>
                    <th>PRODUCTO</th>
                    <th>VENDEDOR</th>
                    <th>CATEGORÍA</th>
                    <th>PRECIO / ENVÍO</th>
                    <th>MÉTRICAS</th>
                    <th>ESTADO</th>
                    <th>ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const st = PRODUCT_STATUS[p.status] || PRODUCT_STATUS.active;
                    const img = getProductMainImage(p.images);
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="user-cell">
                            <div style={{ width: '44px', height: '44px', borderRadius: '10px', overflow: 'hidden', background: '#090d16', flexShrink: 0, border: '1px solid rgba(148,163,184,0.16)' }}>
                              {img ? (
                                <img src={img} alt={p.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>📦</div>
                              )}
                            </div>
                            <div className="user-cell-meta">
                              <span className="user-cell-name">{p.title}</span>
                              <span className="user-cell-email">
                                {p.condition === 'new' ? 'Nuevo' : 'Usado'} · {p.city || 'Cali'} · Stock: {p.stock}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name">{getUserName(p.seller_id)}</span>
                            <span className="user-cell-email">{getUserEmail(p.seller_id)}</span>
                          </div>
                        </td>
                        <td>
                          <span className="role-badge client">{CATEGORY_LABELS[p.category] || p.category}</span>
                        </td>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name" style={{ color: '#4ade80' }}>{formatCOP(p.price_cop)}</span>
                            <span className="user-cell-email">
                              {p.delivery_available ? `Envío: ${formatCOP(p.delivery_fee_cop)}` : 'Sin domicilio'}
                            </span>
                          </div>
                        </td>
                        <td style={{ fontSize: '0.78rem', color: '#cbd5e1', whiteSpace: 'nowrap' }}>
                          👁️ {p.views_count || 0} · 🛒 {p.sales_count || 0} · ❤️ {savedCountsMap[p.id] || 0}
                        </td>
                        <td>
                          <span className="role-badge" style={{ background: st.bg, color: st.color }}>
                            {st.label}
                          </span>
                        </td>
                        <td>
                          <div className="action-buttons-cell-group">
                            <button
                              type="button"
                              className="action-view-btn"
                              onClick={() => {
                                setSelectedProduct(p);
                                setSelectedProductImgIdx(0);
                                setModerationReason(p.moderation_reason || '');
                              }}
                            >
                              Ver / Moderar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : subTab === 'orders' ? (
          /* ================= TAB 2: PEDIDOS & CUSTODIA ================= */
          filteredOrders.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
              No hay pedidos de Comercio Landa registrados con estos filtros.
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="master-users-table">
                <thead>
                  <tr>
                    <th>PRODUCTO / REF</th>
                    <th>COMPRADOR / VENDEDOR</th>
                    <th>DESGLOSE FINANCIERO</th>
                    <th>CÓDIGO</th>
                    <th>ESTADO</th>
                    <th>FECHA</th>
                    <th>ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o) => {
                    const st = ORDER_STATUS[o.status] || ORDER_STATUS.paid;
                    return (
                      <tr key={o.id}>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name">{o.product_title} (x{o.quantity})</span>
                            <span className="user-cell-email">Wompi: {o.wompi_reference || o.wompi_transaction_id || '—'}</span>
                          </div>
                        </td>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name">C: {getUserName(o.buyer_id)}</span>
                            <span className="user-cell-email">V: {getUserName(o.seller_id)}</span>
                          </div>
                        </td>
                        <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                          <div style={{ color: '#ffffff', fontWeight: 700 }}>Total: {formatCOP(o.total_cop)}</div>
                          <div style={{ color: '#818cf8' }}>Landa: {formatCOP(o.landa_commission_cop)} · Wompi: {formatCOP(o.wompi_fee_cop)}</div>
                          <div style={{ color: '#4ade80' }}>Neto Vendedor: {formatCOP(o.seller_net_cop)}</div>
                        </td>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#fbbf24', background: 'rgba(245,158,11,0.14)', padding: '0.25rem 0.55rem', borderRadius: '6px' }}>
                            {o.delivery_code}
                          </span>
                        </td>
                        <td>
                          <span className="role-badge" style={{ background: st.bg, color: st.color }}>
                            {st.label}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#94a3b8' }}>
                          {formatDateTime(o.created_at)}
                        </td>
                        <td>
                          <button type="button" className="action-view-btn" onClick={() => setSelectedOrder(o)}>
                            Detalles
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : subTab === 'payouts' ? (
          /* ================= TAB 3: CONSIGNACIONES ================= */
          filteredPayouts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
              No hay solicitudes de consignación registradas con estos filtros.
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="master-users-table">
                <thead>
                  <tr>
                    <th>VENDEDOR / TITULAR</th>
                    <th>CUENTA DESTINO</th>
                    <th>MONTO</th>
                    <th>REFERENCIA</th>
                    <th>ESTADO</th>
                    <th>SOLICITADO</th>
                    <th>ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayouts.map((req) => {
                    const st = PAYOUT_STATUS[req.status] || PAYOUT_STATUS.pending;
                    return (
                      <tr key={req.id}>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name">{req.holder_name || getUserName(req.seller_id)}</span>
                            <span className="user-cell-email">CC/NIT: {req.holder_document}</span>
                          </div>
                        </td>
                        <td>
                          <div className="user-cell-meta">
                            <span className="user-cell-name">{getProviderLabel(req.wallet_provider, req.bank_name)}</span>
                            <span className="user-cell-email">{req.account_type} · {req.account_number}</span>
                          </div>
                        </td>
                        <td style={{ fontWeight: 800, color: '#4ade80', fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
                          {formatCOP(req.amount_cop)}
                        </td>
                        <td style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                          {req.transfer_reference || '—'}
                        </td>
                        <td>
                          <span className="role-badge" style={{ background: st.bg, color: st.color }}>
                            {st.label}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#94a3b8' }}>
                          {formatDateTime(req.created_at)}
                        </td>
                        <td>
                          <button type="button" className="action-view-btn" onClick={() => openPayoutModal(req)}>
                            {['pending', 'processing'].includes(req.status) ? 'Procesar Pago' : 'Ver Detalle'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : subTab === 'wallets' ? (
          /* ================= TAB 4: BILLETERAS VENDEDORES ================= */
          filteredWallets.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
              No hay billeteras de vendedores configuradas aún.
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="master-users-table">
                <thead>
                  <tr>
                    <th>VENDEDOR</th>
                    <th>CUENTA REGISTRADA</th>
                    <th>EN CUSTODIA</th>
                    <th>DISPONIBLE</th>
                    <th>EN TRÁMITE</th>
                    <th>TOTAL GANADO</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWallets.map((w) => (
                    <tr key={w.user_id}>
                      <td>
                        <div className="user-cell-meta">
                          <span className="user-cell-name">{w.holder_name || getUserName(w.user_id)}</span>
                          <span className="user-cell-email">Doc: {w.holder_document} · {getUserEmail(w.user_id)}</span>
                        </div>
                      </td>
                      <td>
                        <div className="user-cell-meta">
                          <span className="user-cell-name">{getProviderLabel(w.wallet_provider, w.bank_name)}</span>
                          <span className="user-cell-email">{w.account_type} · {w.account_number}</span>
                        </div>
                      </td>
                      <td style={{ color: '#fbbf24', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatCOP(w.escrow_balance)}</td>
                      <td style={{ color: '#4ade80', fontWeight: 800, whiteSpace: 'nowrap' }}>{formatCOP(w.available_balance)}</td>
                      <td style={{ color: '#38bdf8', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatCOP(w.pending_payout_balance)}</td>
                      <td style={{ color: '#ffffff', fontWeight: 800, whiteSpace: 'nowrap' }}>{formatCOP(w.total_earned)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          /* ================= TAB 5: DENUNCIAS & CHECKOUTS ================= */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
            <div>
              <h4 style={{ margin: '0 0 0.75rem 0', color: '#ffffff' }}>🚩 Denuncias de Productos ({filteredReports.length})</h4>
              {filteredReports.length === 0 ? (
                <p style={{ color: '#94a3b8', fontSize: '0.86rem' }}>Sin denuncias registradas.</p>
              ) : (
                <div className="table-wrapper">
                  <table className="master-users-table">
                    <thead>
                      <tr>
                        <th>PRODUCTO</th>
                        <th>REPORTANTE</th>
                        <th>MOTIVO / DETALLE</th>
                        <th>ESTADO</th>
                        <th>ACCIONES</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReports.map((r) => {
                        const prod = productById[r.product_id];
                        return (
                          <tr key={r.id}>
                            <td>
                              <span className="user-cell-name">{prod?.title || `Producto #${String(r.product_id).slice(-6)}`}</span>
                            </td>
                            <td>
                              <span className="user-cell-email">{getUserName(r.reporter_id)}</span>
                            </td>
                            <td>
                              <div className="user-cell-meta">
                                <span className="user-cell-name" style={{ color: '#fca5a5' }}>{r.reason}</span>
                                <span className="user-cell-email">{r.details || '—'}</span>
                              </div>
                            </td>
                            <td>
                              <span className={`status-pill ${r.status === 'open' ? 'pending' : 'green'}`}>
                                • {r.status === 'open' ? 'Abierta' : r.status === 'reviewed' ? 'Revisada' : 'Descartada'}
                              </span>
                            </td>
                            <td>
                              <div className="action-buttons-cell-group">
                                {prod && (
                                  <button
                                    type="button"
                                    className="action-view-btn"
                                    onClick={() => {
                                      setSelectedProduct(prod);
                                      setSelectedProductImgIdx(0);
                                      setModerationReason(r.reason || '');
                                    }}
                                  >
                                    Ver Producto
                                  </button>
                                )}
                                {r.status === 'open' && (
                                  <>
                                    <button
                                      type="button"
                                      className="action-password-btn"
                                      onClick={() => handleUpdateReportStatus(r, 'reviewed')}
                                    >
                                      ✓ Revisada
                                    </button>
                                    <button
                                      type="button"
                                      className="action-delete-btn"
                                      onClick={() => handleUpdateReportStatus(r, 'dismissed')}
                                    >
                                      Descartar
                                    </button>
                                  </>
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
            </div>

            <div>
              <h4 style={{ margin: '0 0 0.75rem 0', color: '#ffffff' }}>💳 Auditoría de Intentos de Checkout Wompi ({checkouts.length})</h4>
              {checkouts.length === 0 ? (
                <p style={{ color: '#94a3b8', fontSize: '0.86rem' }}>Sin intentos de checkout registrados.</p>
              ) : (
                <div className="table-wrapper">
                  <table className="master-users-table">
                    <thead>
                      <tr>
                        <th>REFERENCIA</th>
                        <th>COMPRADOR</th>
                        <th>PRODUCTO</th>
                        <th>MONTO ESPERADO</th>
                        <th>ESTADO</th>
                        <th>FECHA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {checkouts.slice(0, 40).map((c) => {
                        const prod = productById[c.product_id];
                        return (
                          <tr key={c.reference}>
                            <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: '#cbd5e1' }}>{c.reference}</td>
                            <td>{getUserName(c.buyer_id)}</td>
                            <td>{prod?.title || `#${String(c.product_id).slice(-6)}`} (x{c.quantity})</td>
                            <td style={{ fontWeight: 700, color: '#4ade80' }}>{formatCOP(c.expected_total_cop)}</td>
                            <td>
                              <span className={`status-pill ${c.status === 'completed' ? 'green' : 'pending'}`}>
                                • {c.status}
                              </span>
                            </td>
                            <td style={{ fontSize: '0.78rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>{formatDateTime(c.created_at)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ================= MODAL: DETALLE Y MODERACIÓN DE PRODUCTO ================= */}
      {selectedProduct && (() => {
        const prodImages = Array.isArray(selectedProduct.images)
          ? selectedProduct.images.map((im) => (typeof im === 'string' ? im : im?.url || im?.uri)).filter(Boolean)
          : [];
        const activeImg = prodImages[selectedProductImgIdx] || prodImages[0] || null;
        const prodSt = PRODUCT_STATUS[selectedProduct.status] || PRODUCT_STATUS.active;
        const sellerName = getUserName(selectedProduct.seller_id);
        const sellerEmail = getUserEmail(selectedProduct.seller_id);
        const reasonPresets = [
          'Imágenes borrosas o incompletas',
          'Precio o descripción engañosa',
          'Artículo no permitido en LANDA',
          'Falta información del producto'
        ];

        return (
          <div className="finances-modal-backdrop" onClick={() => setSelectedProduct(null)}>
            <div className="finances-modal-card md-prod-modal-card" onClick={(e) => e.stopPropagation()}>
              {/* HEADER */}
              <div className="md-prod-modal-header">
                <div className="md-prod-modal-header-left">
                  <div className="md-prod-modal-badge-icon">📦</div>
                  <div style={{ minWidth: 0 }}>
                    <h3 className="md-prod-modal-title">{selectedProduct.title}</h3>
                    <span style={{ fontSize: '0.76rem', color: 'var(--md-muted)' }}>
                      Publicado {formatDateTime(selectedProduct.created_at)} · {selectedProduct.city || 'Cali'}
                    </span>
                  </div>
                </div>
                <button className="close-modal-btn" onClick={() => setSelectedProduct(null)} aria-label="Cerrar">✕</button>
              </div>

              {/* BODY */}
              <div className="md-prod-modal-body">
                <div className="md-prod-hero-grid">
                  {/* Left: Featured Gallery */}
                  <div>
                    <div className="md-prod-gallery-main">
                      {activeImg ? (
                        <img src={activeImg} alt={selectedProduct.title} />
                      ) : (
                        <span style={{ fontSize: '2.6rem', opacity: 0.5 }}>📦</span>
                      )}
                    </div>
                    {prodImages.length > 1 && (
                      <div className="md-prod-thumbs">
                        {prodImages.map((src, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className={`md-prod-thumb-btn ${idx === selectedProductImgIdx ? 'active' : ''}`}
                            onClick={() => setSelectedProductImgIdx(idx)}
                          >
                            <img src={src} alt={`Vista ${idx + 1}`} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Right: Product Info & Seller */}
                  <div className="md-prod-info-col">
                    <div className="md-prod-pills-row">
                      <span className="role-badge" style={{ background: prodSt.bg, color: prodSt.color }}>
                        ● {prodSt.label}
                      </span>
                      <span className="md-prod-tag">
                        {CATEGORY_LABELS[selectedProduct.category] || selectedProduct.category}
                      </span>
                      <span className="md-prod-tag">
                        {selectedProduct.condition === 'new' ? '✨ Nuevo' : '🔄 Usado'}
                      </span>
                      <span className="md-prod-tag">
                        Stock: {selectedProduct.stock} uds
                      </span>
                    </div>

                    <div className="md-prod-price-row">
                      <span className="md-prod-price-val">{formatCOP(selectedProduct.price_cop)}</span>
                      <span className="md-prod-delivery-pill">
                        {selectedProduct.delivery_available
                          ? `🚚 Envío ${formatCOP(selectedProduct.delivery_fee_cop)}`
                          : '📍 Retiro en persona'}
                      </span>
                    </div>

                    <div className="md-prod-seller-card">
                      <div className="md-prod-seller-avatar">
                        {sellerName.charAt(0).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <span style={{ fontSize: '0.7rem', color: 'var(--md-muted)', fontWeight: 700, display: 'block', letterSpacing: '0.05em' }}>
                          VENDEDOR
                        </span>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--md-text)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sellerName}
                        </strong>
                        {sellerEmail && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--md-muted)' }}>{sellerEmail}</span>
                        )}
                      </div>
                    </div>

                    <div className="md-prod-metrics-row">
                      <div className="md-prod-metric-box">
                        <strong>👁️ {selectedProduct.views_count || 0}</strong>
                        <span>Vistas</span>
                      </div>
                      <div className="md-prod-metric-box">
                        <strong>🛒 {selectedProduct.sales_count || 0}</strong>
                        <span>Ventas</span>
                      </div>
                      <div className="md-prod-metric-box">
                        <strong>❤️ {savedCountsMap[selectedProduct.id] || 0}</strong>
                        <span>Guardados</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div className="md-prod-desc-box">
                  <span className="md-prod-desc-label">Descripción del Producto</span>
                  <p className="md-prod-desc-text">
                    {selectedProduct.description || 'El vendedor no agregó una descripción adicional.'}
                  </p>
                </div>

                {/* Moderation Controls */}
                <div className="md-prod-moderation-box">
                  <label style={{ fontSize: '0.8rem', color: 'var(--md-text-secondary)', fontWeight: 700 }}>
                    Motivo de moderación <span style={{ color: 'var(--md-muted)', fontWeight: 500 }}>(opcional, recomendado si rechazas)</span>
                  </label>
                  <div className="md-prod-reason-presets">
                    {reasonPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="md-reason-preset-btn"
                        onClick={() => setModerationReason(preset)}
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="Escribe una observación para el vendedor..."
                    value={moderationReason}
                    onChange={(e) => setModerationReason(e.target.value)}
                    style={{ width: '100%', padding: '0.75rem 0.95rem', borderRadius: '12px', background: 'var(--md-surface-2)', border: '1px solid var(--md-border-strong)', color: 'var(--md-text)', fontSize: '0.88rem' }}
                  />

                  <div className="md-prod-actions-grid">
                    <button
                      type="button"
                      className="md-prod-action-btn approve"
                      disabled={busyProduct}
                      onClick={() => handleModerateProduct(selectedProduct, 'active')}
                    >
                      ✓ Aprobar / Activar
                    </button>
                    <button
                      type="button"
                      className="md-prod-action-btn pause"
                      disabled={busyProduct}
                      onClick={() => handleModerateProduct(selectedProduct, 'paused')}
                    >
                      ⏸ Pausar
                    </button>
                    <button
                      type="button"
                      className="md-prod-action-btn reject"
                      disabled={busyProduct}
                      onClick={() => handleModerateProduct(selectedProduct, 'rejected', moderationReason)}
                    >
                      ✕ Rechazar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: DETALLE DE PEDIDO & DISPUTAS ================= */}
      {selectedOrder && (
        <div className="finances-modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <div className="finances-modal-card" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
            <div className="finances-modal-header">
              <h3>🧾 Pedido Comercio — {selectedOrder.product_title}</h3>
              <button className="close-modal-btn" onClick={() => setSelectedOrder(null)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: '#090d16', padding: '1rem', borderRadius: '12px' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>COMPRADOR</span>
                  <strong style={{ color: '#ffffff', fontSize: '0.86rem' }}>{getUserName(selectedOrder.buyer_id)}</strong>
                  <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>📞 {selectedOrder.buyer_phone || '—'}</div>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>VENDEDOR</span>
                  <strong style={{ color: '#ffffff', fontSize: '0.86rem' }}>{getUserName(selectedOrder.seller_id)}</strong>
                  <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Código: {selectedOrder.delivery_code}</div>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>DIRECCIÓN DE ENVÍO</span>
                  <strong style={{ color: '#cbd5e1', fontSize: '0.83rem' }}>{selectedOrder.shipping_address || 'Acordar en chat'}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>WOMPI TX / REF</span>
                  <strong style={{ color: '#38bdf8', fontSize: '0.82rem' }}>{selectedOrder.wompi_transaction_id || selectedOrder.wompi_reference || '—'}</strong>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.6rem' }}>
                <div style={{ background: '#0f172a', padding: '0.7rem', borderRadius: '10px', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block' }}>TOTAL</span>
                  <strong style={{ color: '#ffffff', fontSize: '0.9rem' }}>{formatCOP(selectedOrder.total_cop)}</strong>
                </div>
                <div style={{ background: '#0f172a', padding: '0.7rem', borderRadius: '10px', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block' }}>LANDA</span>
                  <strong style={{ color: '#818cf8', fontSize: '0.9rem' }}>{formatCOP(selectedOrder.landa_commission_cop)}</strong>
                </div>
                <div style={{ background: '#0f172a', padding: '0.7rem', borderRadius: '10px', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block' }}>WOMPI</span>
                  <strong style={{ color: '#38bdf8', fontSize: '0.9rem' }}>{formatCOP(selectedOrder.wompi_fee_cop)}</strong>
                </div>
                <div style={{ background: '#0f172a', padding: '0.7rem', borderRadius: '10px', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block' }}>NETO VENDEDOR</span>
                  <strong style={{ color: '#4ade80', fontSize: '0.9rem' }}>{formatCOP(selectedOrder.seller_net_cop)}</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                <span>Pagado: {formatDateTime(selectedOrder.paid_at)}</span>
                <span>Enviado: {formatDateTime(selectedOrder.shipped_at)}</span>
                <span>Entregado: {formatDateTime(selectedOrder.delivered_at)}</span>
              </div>

              {selectedOrder.tracking_note && (
                <div style={{ background: 'rgba(56, 189, 248, 0.1)', padding: '0.65rem 0.85rem', borderRadius: '10px', fontSize: '0.82rem', color: '#bae6fd' }}>
                  Nota envío: {selectedOrder.tracking_note}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {['paid', 'shipped', 'disputed'].includes(selectedOrder.status) && (
                  <>
                    <button
                      type="button"
                      className="btn-action-approve"
                      disabled={busyOrder}
                      onClick={() => handleUpdateOrderStatus(selectedOrder, 'delivered')}
                    >
                      ✅ Marcar Entregado
                    </button>
                    <button
                      type="button"
                      className="btn-action-reject"
                      disabled={busyOrder}
                      onClick={() => handleUpdateOrderStatus(selectedOrder, 'refunded')}
                    >
                      ↩️ Marcar Reembolsado
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: PROCESAR CONSIGNACIÓN ================= */}
      {selectedPayout && (
        <div className="finances-modal-backdrop" onClick={() => setSelectedPayout(null)}>
          <div className="finances-modal-card" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
            <div className="finances-modal-header">
              <h3>💸 Procesar Consignación — {formatCOP(selectedPayout.amount_cop)}</h3>
              <button className="close-modal-btn" onClick={() => setSelectedPayout(null)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: '#090d16', padding: '1rem', borderRadius: '12px' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>TITULAR</span>
                  <strong style={{ color: '#ffffff', fontSize: '0.88rem' }}>{selectedPayout.holder_name}</strong>
                  <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>CC/NIT: {selectedPayout.holder_document}</div>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block' }}>DESTINO</span>
                  <strong style={{ color: '#4ade80', fontSize: '0.88rem' }}>
                    {getProviderLabel(selectedPayout.wallet_provider, selectedPayout.bank_name)}
                  </strong>
                  <div style={{ fontSize: '0.8rem', color: '#f8fafc', fontWeight: 700 }}>
                    {selectedPayout.account_type} · {selectedPayout.account_number}
                  </div>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Nuevo Estado
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {['processing', 'completed', 'rejected'].map((stKey) => (
                    <button
                      key={stKey}
                      type="button"
                      className={`chip-btn ${payoutActionStatus === stKey ? 'active' : ''}`}
                      onClick={() => setPayoutActionStatus(stKey)}
                    >
                      {PAYOUT_STATUS[stKey].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Referencia de Transferencia {payoutActionStatus === 'completed' && <span style={{ color: '#ef4444' }}>*</span>}
                </label>
                <input
                  type="text"
                  placeholder="Ej: NEQUI-98341209 o CUS PSE..."
                  value={transferRefInput}
                  onChange={(e) => setTransferRefInput(e.target.value)}
                  style={{ width: '100%', padding: '0.7rem 0.85rem', borderRadius: '10px', background: '#090d16', border: '1px solid rgba(148,163,184,0.2)', color: '#ffffff' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Comprobante de Consignación (Opcional)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="url"
                    placeholder="https://... o sube una captura"
                    value={receiptUrlInput}
                    onChange={(e) => setReceiptUrlInput(e.target.value)}
                    style={{ flex: 1, padding: '0.7rem 0.85rem', borderRadius: '10px', background: '#090d16', border: '1px solid rgba(148,163,184,0.2)', color: '#ffffff' }}
                  />
                  <input
                    ref={receiptFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => e.target.files?.[0] && handleReceiptFileUpload(e.target.files[0])}
                  />
                  <button
                    type="button"
                    className="md-queue-cta"
                    disabled={uploadingReceipt}
                    onClick={() => receiptFileRef.current?.click()}
                  >
                    {uploadingReceipt ? 'Subiendo...' : '📷 Subir'}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Notas Administrativas
                </label>
                <textarea
                  rows="2"
                  placeholder="Observaciones internas o motivo de rechazo..."
                  value={adminNotesInput}
                  onChange={(e) => setAdminNotesInput(e.target.value)}
                  style={{ width: '100%', padding: '0.7rem 0.85rem', borderRadius: '10px', background: '#090d16', border: '1px solid rgba(148,163,184,0.2)', color: '#ffffff' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end' }}>
                <button type="button" className="btn-cancel-action" onClick={() => setSelectedPayout(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="md-quick-action-btn"
                  disabled={busyPayout}
                  onClick={handleProcessPayout}
                >
                  {busyPayout ? 'Procesando...' : '💾 Guardar y Notificar Vendedor'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default AdminCommerce;

