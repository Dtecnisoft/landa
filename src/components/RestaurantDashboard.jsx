import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import logo from '../assets/images/logo.png';
import { useToast } from '../context/ToastContext';
import { uploadToCloudinary, getOptimizedVideoUrl, isVideoUrl } from '../services/cloudinaryService';
import LogoutConfirmModal from './LogoutConfirmModal';
import '../styles/master-dashboard.css';

const FOOD_CATEGORIES = [
  { id: 'all', name: 'Todos', image: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=200&auto=format&fit=crop', icon: '🍽️', color: 'rgba(255,255,255,0.08)' },
  { id: 'pizza', name: 'Pizza', image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=200&auto=format&fit=crop', icon: '🍕', color: '#FFEBEB' },
  { id: 'burgers', name: 'Burgers', image: 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?q=80&w=200&auto=format&fit=crop', icon: '🍔', color: '#FFF3E0' },
  { id: 'asados', name: 'Asados', image: 'https://images.unsplash.com/photo-1544025162-d76694265947?q=80&w=200&auto=format&fit=crop', icon: '🥩', color: '#FFF0E6' },
  { id: 'saludable', name: 'Saludable', image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?q=80&w=200&auto=format&fit=crop', icon: '🥗', color: '#E8F5E9' },
  { id: 'sushi', name: 'Sushi', image: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?q=80&w=200&auto=format&fit=crop', icon: '🍣', color: '#E0F7FA' },
  { id: 'tacos', name: 'Tacos', image: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?q=80&w=200&auto=format&fit=crop', icon: '🌮', color: '#FFF9C4' },
  { id: 'postres', name: 'Postres', image: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?q=80&w=200&auto=format&fit=crop', icon: '🍰', color: '#FCE4EC' },
  { id: 'bebidas', name: 'Bebidas', image: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?q=80&w=200&auto=format&fit=crop', icon: '🥤', color: '#E0F2FE' },
];

function formatPrice(val) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(val || 0);
}

function RestaurantDashboard() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [user, setUser] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [restaurantBalance, setRestaurantBalance] = useState(0);

  // Orders State
  const [activeOrders, setActiveOrders] = useState([]);
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(false);

  // Dashboard Sidebar State
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Publish / Edit Modal State
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [dishToEdit, setDishToEdit] = useState(null);
  const [dishForm, setDishForm] = useState({
    name: '',
    description: '',
    price: '',
    category: 'burgers',
    image_url: '',
  });
  const [savingDish, setSavingDish] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  // Load User & Role
  useEffect(() => {
    const savedUser = localStorage.getItem('landa_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        setUser(parsed);
      } catch (e) {
        console.error(e);
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        supabase
          .from('users')
          .select('id, role, name, balance')
          .eq('id', session.user.id)
          .single()
          .then(({ data }) => {
            const u = {
              id: session.user.id,
              email: session.user.email,
              name: data?.name || session.user.email?.split('@')[0] || 'Restaurante',
              role: data?.role || 'restaurant',
              balance: data?.balance || 0,
            };
            setUser(u);
            setRestaurantBalance(data?.balance || 0);
          });
      }
    });
  }, []);

  const isRestaurant = user?.role === 'restaurant' || user?.role === 'admin' || user?.email?.includes('admin');

  // Load Dishes for Restaurant
  const loadDishes = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('dishes')
        .select('*');

      if (selectedCategory !== 'all') {
        query = query.eq('category', selectedCategory);
      }

      if (user?.id && !user?.email?.includes('admin')) {
        query = query.eq('restaurant_id', user.id);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) throw error;

      if (data && data.length > 0) {
        setDishes(data);
      } else {
        // Demo fallback dishes
        setDishes([
          {
            id: 'dish-101',
            name: 'Hamburguesa Landa Especial',
            description: 'Carne artesanal 180g, doble queso cheddar, tocineta y salsa especial.',
            price: 24900,
            category: 'burgers',
            image_url: 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?q=80&w=600&auto=format&fit=crop',
            restaurant_id: user?.id || 'demo-rest-1',
          },
          {
            id: 'dish-102',
            name: 'Pizza Napolitana Familiar',
            description: 'Masa madre, salsa de tomate fresco, queso mozzarella y albahaca.',
            price: 38000,
            category: 'pizza',
            image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=600&auto=format&fit=crop',
            restaurant_id: user?.id || 'demo-rest-1',
          },
        ]);
      }
    } catch (e) {
      console.error('Error loading restaurant dishes:', e);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, user?.id, user?.email]);

  useEffect(() => {
    loadDishes();
  }, [loadDishes]);

  // Load Active Orders for Restaurant
  const loadOrders = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*, client:user_id(name)')
        .eq('restaurant_id', user.id)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setActiveOrders(data);
      }
    } catch (e) {
      console.error('Error loading orders:', e);
    }
  }, [user?.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Handle Local File Upload (Image or Video) to Cloudinary
  const handleFileUpload = async (file) => {
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');

    if (!isImage && !isVideo) {
      showToast('Por favor selecciona un archivo de imagen (JPG, PNG, WebP) o video (MP4, MOV, WebM).', 'warning', 'Formato No Soportado');
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      showToast('El archivo es demasiado grande. El límite máximo es 100 MB.', 'warning', 'Archivo Muy Grande');
      return;
    }

    setUploadingMedia(true);
    setUploadProgress(0);

    try {
      const resourceType = isVideo ? 'video' : 'image';
      const secureUrl = await uploadToCloudinary(file, resourceType, (progress) => {
        setUploadProgress(progress);
      });

      setDishForm((prev) => ({ ...prev, image_url: secureUrl }));
      showToast(
        isVideo ? '¡Video subido con éxito a Cloudinary!' : '¡Imagen subida con éxito a Cloudinary!',
        'success',
        'Archivo Cargado'
      );
    } catch (error) {
      console.error('Error al subir archivo a Cloudinary:', error);
      showToast(error.message || 'Error al subir el archivo local.', 'error', 'Error de Carga');
    } finally {
      setUploadingMedia(false);
      setUploadProgress(0);
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  // Open Publish/Edit Modal
  const handleOpenPublishModal = (dish = null) => {
    if (dish) {
      setDishToEdit(dish);
      setDishForm({
        name: dish.name || '',
        description: dish.description || '',
        price: dish.price ? dish.price.toString() : '',
        category: dish.category || 'burgers',
        image_url: dish.image_url || '',
      });
    } else {
      setDishToEdit(null);
      setDishForm({
        name: '',
        description: '',
        price: '',
        category: 'burgers',
        image_url: '',
      });
    }
    setIsPublishModalOpen(true);
  };

  // Save Dish (Insert/Update)
  const handleSaveDish = async (e) => {
    e.preventDefault();
    if (!dishForm.name || !dishForm.price) {
      showToast('Por favor ingresa el nombre y precio del plato.', 'warning', 'Campos Incompletos');
      return;
    }

    setSavingDish(true);
    try {
      const payload = {
        restaurant_id: user?.id || 'demo-rest-id',
        name: dishForm.name,
        description: dishForm.description,
        price: parseFloat(dishForm.price),
        category: dishForm.category,
        image_url: dishForm.image_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=600&auto=format&fit=crop',
      };

      if (dishToEdit) {
        const { error } = await supabase.from('dishes').update(payload).eq('id', dishToEdit.id);
        if (error) throw error;
        showToast(`El plato "${dishForm.name}" ha sido actualizado.`, 'success', 'Plato Actualizado');
      } else {
        const { error } = await supabase.from('dishes').insert(payload);
        if (error) throw error;
        showToast(`¡El plato "${dishForm.name}" ha sido publicado en tu menú!`, 'success', 'Plato Publicado');
      }

      setIsPublishModalOpen(false);
      loadDishes();
    } catch (err) {
      console.error(err);
      showToast('No se pudo guardar el plato en la base de datos.', 'error', 'Error al Guardar');
    } finally {
      setSavingDish(false);
    }
  };

  // Delete Dish
  const handleDeleteDish = async (dishId, dishName) => {
    if (!window.confirm(`¿Estás seguro de que deseas eliminar "${dishName}" de tu menú?`)) return;

    try {
      const { error } = await supabase.from('dishes').delete().eq('id', dishId);
      if (error) throw error;
      setDishes((prev) => prev.filter((d) => d.id !== dishId));
      showToast(`El plato "${dishName}" fue eliminado de la carta.`, 'info', 'Plato Eliminado');
    } catch (e) {
      console.error(e);
      showToast('No se pudo eliminar el plato.', 'error', 'Error al Eliminar');
    }
  };

  // Filter dishes by search and category
  const filteredDishes = dishes.filter((dish) => {
    const q = searchQuery.toLowerCase().trim();
    const name = (dish.name || '').toLowerCase();
    const desc = (dish.description || '').toLowerCase();

    if (q.length > 0 && !name.includes(q) && !desc.includes(q)) {
      return false;
    }
    return true;
  });

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Error signing out:', e);
    } finally {
      setLoggingOut(false);
      setLogoutModalOpen(false);
    }
    localStorage.removeItem('landa_user');
    showToast('Sesión de restaurante cerrada correctamente.', 'info', '🏪 ¡Hasta pronto!');
    navigate('/');
  };

  const restaurantInitial = (user?.name || 'R').charAt(0).toUpperCase();

  return (
    <div className="master-panel-page" style={{ paddingBottom: 0 }}>
      <div className={`md-shell ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="md-backdrop" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />

        {/* PERSISTENT RESTAURANT SIDEBAR */}
        <aside className="md-sidebar" aria-label="Navegación Portal Restaurante">
          <div className="md-sidebar-header">
            <button
              type="button"
              className="md-sidebar-brand"
              onClick={() => setMobileMenuOpen(false)}
            >
              <img src={logo} alt="Landa" className="md-sidebar-logo" />
              <div className="md-sidebar-brand-text">
                <span className="md-sidebar-brand-name">LANDA</span>
                <span className="md-sidebar-brand-tag" style={{ color: '#fb923c' }}>Comercio Aliado</span>
              </div>
            </button>

            <button
              type="button"
              className="md-collapse-btn"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Expandir menú' : 'Colapsar menú'}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                style={{ transform: sidebarCollapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }}
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          </div>

          <nav className="md-sidebar-nav">
            <div className="md-nav-group">
              <div className="md-nav-group-label">Mi Restaurante</div>
              <button
                type="button"
                className="md-nav-item active"
                onClick={() => setMobileMenuOpen(false)}
                title={sidebarCollapsed ? 'Carta de Platos' : undefined}
              >
                <span className="md-nav-item-left">
                  <span className="md-nav-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="3" width="7" height="9" rx="1.5" />
                      <rect x="14" y="3" width="7" height="5" rx="1.5" />
                      <rect x="14" y="12" width="7" height="9" rx="1.5" />
                      <rect x="3" y="16" width="7" height="5" rx="1.5" />
                    </svg>
                  </span>
                  <span className="md-nav-label">Carta de Platos</span>
                </span>
                <span className="md-nav-badge">{dishes.length}</span>
              </button>

              {isRestaurant && (
                <>
                  <button
                    type="button"
                    className="md-nav-item"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setIsOrdersModalOpen(true);
                    }}
                    title={sidebarCollapsed ? 'Pedidos Recibidos' : undefined}
                  >
                    <span className="md-nav-item-left">
                      <span className="md-nav-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                          <line x1="3" y1="6" x2="21" y2="6" />
                          <path d="M16 10a4 4 0 0 1-8 0" />
                        </svg>
                      </span>
                      <span className="md-nav-label">Pedidos Recibidos</span>
                    </span>
                    <span className={`md-nav-badge ${activeOrders.length > 0 ? 'warning' : ''}`}>{activeOrders.length}</span>
                  </button>

                  <button
                    type="button"
                    className="md-nav-item"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleOpenPublishModal(null);
                    }}
                    title={sidebarCollapsed ? 'Publicar Nuevo Plato' : undefined}
                  >
                    <span className="md-nav-item-left">
                      <span className="md-nav-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="12" y1="5" x2="12" y2="19" />
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                      </span>
                      <span className="md-nav-label">Publicar Plato</span>
                    </span>
                  </button>
                </>
              )}
            </div>

            <div className="md-nav-group">
              <div className="md-nav-group-label">Accesos</div>
              <button
                type="button"
                className="md-nav-item"
                onClick={() => navigate('/restaurantes')}
                title={sidebarCollapsed ? 'Ver Vista Pública' : undefined}
              >
                <span className="md-nav-item-left">
                  <span className="md-nav-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="2" y1="12" x2="22" y2="12" />
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                    </svg>
                  </span>
                  <span className="md-nav-label">Vista Pública</span>
                </span>
              </button>

              <button
                type="button"
                className="md-nav-item"
                onClick={() => navigate('/')}
                title={sidebarCollapsed ? 'Volver al Inicio' : undefined}
              >
                <span className="md-nav-item-left">
                  <span className="md-nav-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>
                  </span>
                  <span className="md-nav-label">Ir al Inicio</span>
                </span>
              </button>
            </div>
          </nav>

          <div className="md-sidebar-footer">
            <div className="md-profile-card">
              <div className="md-profile-avatar" style={{ background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)' }}>
                {restaurantInitial}
                <span className="md-profile-online-dot" />
              </div>
              <div className="md-profile-meta">
                <span className="md-profile-name">{user?.name || 'Mi Restaurante'}</span>
                <span className="md-profile-role">● Comercio Activo</span>
              </div>
            </div>

            <div className="md-sidebar-footer-actions" style={{ gridTemplateColumns: '1fr' }}>
              <button
                type="button"
                className="md-footer-btn danger"
                onClick={() => {
                  setMobileMenuOpen(false);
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

        {/* MAIN COLUMN */}
        <div className="md-main-column">
          <header className="md-topbar">
            <div className="md-topbar-left">
              <button
                type="button"
                className="md-mobile-menu-btn"
                onClick={() => setMobileMenuOpen(true)}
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
                  <span>LANDA Comercio</span>
                  <span>/</span>
                  <span>Gestión</span>
                </div>
                <h1 className="md-page-title">{user?.name || 'Mi Restaurante'}</h1>
              </div>
            </div>

            {isRestaurant && (
              <div className="md-topbar-right">
                <div className="md-quick-search">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Buscar en mi carta..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="md-topbar-btn"
                  onClick={() => {
                    loadDishes();
                    loadOrders();
                  }}
                  title="Actualizar menú y pedidos"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="23 4 23 10 17 10" />
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="md-quick-action-btn"
                  style={{ background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)', borderColor: 'rgba(234, 88, 12, 0.5)' }}
                  onClick={() => handleOpenPublishModal(null)}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span>Nuevo Plato</span>
                </button>
              </div>
            )}
          </header>

          <main className="md-content">
            {!isRestaurant ? (
              <div className="md-card" style={{ textAlign: 'center', padding: '3.5rem 1.5rem', alignItems: 'center' }}>
                <span style={{ fontSize: '3rem' }}>🔒</span>
                <h2 style={{ color: '#ffffff', margin: 0 }}>Acceso Restringido a Comercios</h2>
                <p style={{ color: '#94a3b8', maxWidth: '500px', margin: '0 auto' }}>
                  Esta sección es exclusiva para restaurantes registrados en Landa. Por favor inicia sesión con tu cuenta de comercio para administrar tu carta y pedidos.
                </p>
                <button
                  className="md-quick-action-btn"
                  onClick={() => navigate('/')}
                  style={{ background: '#ea580c', borderColor: '#ea580c', marginTop: '0.75rem' }}
                >
                  Regresar al Inicio / Iniciar Sesión
                </button>
              </div>
            ) : (
              <>
                {/* WELCOME STRIP */}
                <section
                  className="md-overview-welcome"
                  style={{
                    background: 'linear-gradient(135deg, rgba(234, 88, 12, 0.24) 0%, rgba(15, 23, 42, 0.95) 62%, rgba(245, 158, 11, 0.14) 100%)',
                    borderColor: 'rgba(234, 88, 12, 0.32)'
                  }}
                >
                  <div>
                    <h2 className="md-welcome-title">Panel de Control: {user?.name || 'Mi Restaurante'}</h2>
                    <p className="md-welcome-sub">
                      Gestiona tu carta en tiempo real, actualiza precios y controla los pedidos recibidos.
                    </p>
                  </div>
                  <div className="md-welcome-pills">
                    <button
                      type="button"
                      className="md-queue-cta"
                      style={{ background: 'rgba(234, 88, 12, 0.16)', borderColor: 'rgba(234, 88, 12, 0.4)', color: '#fdba74' }}
                      onClick={() => setIsOrdersModalOpen(true)}
                    >
                      📋 Pedidos ({activeOrders.length})
                    </button>
                    <button
                      type="button"
                      className="md-queue-cta"
                      style={{ background: '#ea580c', borderColor: '#ea580c', color: '#ffffff' }}
                      onClick={() => showToast('Solicitud de transferencia enviada a tu cuenta bancaria registrada.', 'success', 'Retiro de Dinero')}
                    >
                      💳 Retirar Saldo
                    </button>
                  </div>
                </section>

                {/* KPI CARDS */}
                <section className="md-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                  <div className="md-kpi-card" style={{ '--kpi-accent': '#22c55e' }}>
                    <div className="md-kpi-top">
                      <div className="md-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}>
                        💰
                      </div>
                      <span className="md-kpi-trend green">Disponible</span>
                    </div>
                    <div>
                      <h3 className="md-kpi-value" style={{ color: '#4ade80' }}>{formatPrice(restaurantBalance)}</h3>
                      <div className="md-kpi-label">Saldo Acumulado (COP)</div>
                      <div className="md-kpi-meta">Listo para transferir a tu cuenta</div>
                    </div>
                  </div>

                  <div className="md-kpi-card" style={{ '--kpi-accent': '#ea580c' }}>
                    <div className="md-kpi-top">
                      <div className="md-kpi-icon" style={{ background: 'rgba(234, 88, 12, 0.16)', color: '#fb923c' }}>
                        🍽️
                      </div>
                      <span className="md-kpi-trend amber">Activos</span>
                    </div>
                    <div>
                      <h3 className="md-kpi-value">{dishes.length}</h3>
                      <div className="md-kpi-label">Platos en tu Carta</div>
                      <div className="md-kpi-meta">Visibles en la App Móvil LANDA</div>
                    </div>
                  </div>

                  <div
                    className="md-kpi-card"
                    style={{ '--kpi-accent': '#38bdf8' }}
                    onClick={() => setIsOrdersModalOpen(true)}
                  >
                    <div className="md-kpi-top">
                      <div className="md-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                        📋
                      </div>
                      <span className="md-kpi-trend cyan">Ver lista →</span>
                    </div>
                    <div>
                      <h3 className="md-kpi-value">{activeOrders.length}</h3>
                      <div className="md-kpi-label">Pedidos Recibidos</div>
                      <div className="md-kpi-meta">Historial y pedidos en preparación</div>
                    </div>
                  </div>
                </section>

                {/* CATEGORIES & FILTER CARD */}
                <div className="md-card">
                  <div className="restaurant-tabs-row" style={{ overflowX: 'auto', paddingBottom: '0.25rem', display: 'flex', gap: '0.6rem' }}>
                    {FOOD_CATEGORIES.map((cat) => {
                      const isActive = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          className={`restaurant-tab-btn ${isActive ? 'active' : ''}`}
                          onClick={() => setSelectedCategory(cat.id)}
                          style={{
                            borderColor: isActive ? '#ea580c' : 'transparent',
                            color: isActive ? '#ffffff' : '#94a3b8',
                            background: isActive ? 'rgba(234, 88, 12, 0.2)' : 'rgba(15, 23, 42, 0.6)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.55rem',
                            padding: '0.5rem 0.9rem',
                            borderRadius: '20px',
                            transition: 'all 0.2s ease',
                          }}
                        >
                          <img
                            src={cat.image}
                            alt={cat.name}
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '50%',
                              objectFit: 'cover',
                              border: isActive ? '2px solid #ea580c' : '1px solid rgba(255,255,255,0.2)',
                              boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
                            }}
                          />
                          <span className="tab-label" style={{ fontWeight: isActive ? 800 : 600 }}>{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* DISHES LIST GRID */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <h3 style={{ color: '#ffffff', margin: 0, fontSize: '1.15rem' }}>Carta de Platos Publicados ({filteredDishes.length})</h3>
                    <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Los clientes ven estos platos en la App Móvil</span>
                  </div>

                  {loading ? (
                    <div className="md-card" style={{ textAlign: 'center', padding: '3rem' }}>
                      <span style={{ fontSize: '2rem', display: 'block', marginBottom: '0.5rem' }}>⏳</span>
                      <p style={{ color: '#94a3b8' }}>Cargando carta de platos...</p>
                    </div>
                  ) : filteredDishes.length === 0 ? (
                    <div className="md-card" style={{ textAlign: 'center', padding: '3.5rem 1.5rem', gap: '0.75rem' }}>
                      <span style={{ fontSize: '3rem' }}>🍲</span>
                      <h3 style={{ color: '#ffffff', margin: 0, fontSize: '1.2rem' }}>No tienes platos publicados</h3>
                      <p style={{ color: '#8a99ad', margin: 0, fontSize: '0.9rem' }}>
                        Presiona el botón "Nuevo Plato" para agregar tus primeras especialidades a la carta.
                      </p>
                    </div>
                  ) : (
                    <div className="restaurants-cards-grid">
                      {filteredDishes.map((dish) => (
                        <div key={dish.id} className="restaurant-master-card" style={{ display: 'flex', flexDirection: 'column' }}>
                          <div style={{ position: 'relative', width: '100%', height: '170px', borderRadius: '12px', overflow: 'hidden', marginBottom: '0.85rem', background: '#0f172a' }}>
                            {isVideoUrl(dish.image_url) ? (
                              <video
                                src={getOptimizedVideoUrl(dish.image_url)}
                                controls
                                playsInline
                                muted
                                loop
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            ) : (
                              <img
                                src={dish.image_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=600&auto=format&fit=crop'}
                                alt={dish.name}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                onError={(e) => { e.target.src = 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=600&auto=format&fit=crop'; }}
                              />
                            )}
                            <span style={{ position: 'absolute', bottom: '10px', right: '10px', background: '#ea580c', color: '#ffffff', padding: '0.3rem 0.75rem', borderRadius: '10px', fontWeight: 900, fontSize: '0.95rem', zIndex: 2 }}>
                              {formatPrice(dish.price)}
                            </span>
                          </div>

                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <h3 style={{ margin: 0, color: '#ffffff', fontSize: '1.1rem' }}>{dish.name}</h3>
                            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.84rem', lineHeight: 1.4, flex: 1 }}>
                              {dish.description}
                            </p>
                          </div>

                          {/* ACTION BUTTONS */}
                          <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', gap: '0.5rem' }}>
                            <button
                              className="btn-action-approve"
                              style={{ flex: 1, background: '#3b82f6', borderColor: '#3b82f6' }}
                              onClick={() => handleOpenPublishModal(dish)}
                            >
                              ✏️ Editar
                            </button>
                            <button
                              className="btn-action-reject"
                              style={{ flex: 1 }}
                              onClick={() => handleDeleteDish(dish.id, dish.name)}
                            >
                              🗑️ Eliminar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </main>
        </div>
      </div>

      {/* PUBLISH / EDIT MODAL */}
      {isPublishModalOpen && (
        <div className="finances-modal-backdrop" onClick={() => setIsPublishModalOpen(false)}>
          <div
            className="finances-modal-card"
            style={{ maxWidth: '580px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="finances-modal-header" style={{ padding: '1.25rem 1.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ fontSize: '1.4rem' }}>{dishToEdit ? '✏️' : '🍔'}</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#ffffff', fontWeight: 800 }}>
                    {dishToEdit ? 'Editar Plato de la Carta' : 'Publicar Nuevo Plato'}
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    {dishToEdit ? 'Actualiza la información de tu menú' : 'Ingresa los detalles para ofrecer a la comunidad'}
                  </span>
                </div>
              </div>
              <button className="close-modal-btn" onClick={() => setIsPublishModalOpen(false)}>✕</button>
            </div>

            <div className="finances-modal-body" style={{ padding: '1.5rem 1.75rem', overflowY: 'auto', flex: 1 }}>
              <form onSubmit={handleSaveDish} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* LIVE PHOTO / VIDEO PREVIEW */}
                <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center', background: '#090d16', padding: '1rem', borderRadius: '16px', border: '1px dashed rgba(249, 115, 22, 0.3)' }}>
                  <div style={{ width: '90px', height: '90px', borderRadius: '14px', overflow: 'hidden', background: '#1e293b', flexShrink: 0, border: '2px solid #ea580c', position: 'relative' }}>
                    {isVideoUrl(dishForm.image_url) ? (
                      <video
                        src={getOptimizedVideoUrl(dishForm.image_url)}
                        autoPlay
                        loop
                        muted
                        playsInline
                        controls
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <img
                        src={dishForm.image_url || 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=400&auto=format&fit=crop'}
                        alt="Vista Previa"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={(e) => { e.target.src = 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=400&auto=format&fit=crop'; }}
                      />
                    )}
                  </div>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#ea580c', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {isVideoUrl(dishForm.image_url) ? '🎥 Vista Previa del Video' : '📷 Vista Previa de la Foto'}
                    </span>
                    <h4 style={{ margin: '0.2rem 0', color: '#ffffff', fontSize: '1rem' }}>{dishForm.name || 'Nombre del Plato'}</h4>
                    <span style={{ color: '#4ade80', fontWeight: 900, fontSize: '0.95rem' }}>
                      {dishForm.price ? formatPrice(dishForm.price) : '$ 0 COP'}
                    </span>
                  </div>
                </div>

                {/* NOMBRE DEL PLATO */}
                <div>
                  <label style={{ display: 'block', color: '#e2e8f0', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 700 }}>
                    Nombre del Plato <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Hamburguesa Doble Carne Artesanal"
                    value={dishForm.name}
                    onChange={(e) => setDishForm({ ...dishForm, name: e.target.value })}
                    style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '12px', background: '#090d16', border: '1px solid rgba(255,255,255,0.15)', color: '#ffffff', fontSize: '0.92rem' }}
                  />
                </div>

                {/* DESCRIPCIÓN */}
                <div>
                  <label style={{ display: 'block', color: '#e2e8f0', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 700 }}>
                    Descripción e Ingredientes
                  </label>
                  <textarea
                    rows="3"
                    placeholder="Ej: Carne de res 180g a la parrilla, tocineta ahumada, doble queso cheddar, cebolla caramelizada y salsa especial..."
                    value={dishForm.description}
                    onChange={(e) => setDishForm({ ...dishForm, description: e.target.value })}
                    style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '12px', background: '#090d16', border: '1px solid rgba(255,255,255,0.15)', color: '#ffffff', fontSize: '0.92rem', resize: 'vertical' }}
                  />
                </div>

                {/* PRECIO Y CATEGORÍA */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', color: '#e2e8f0', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 700 }}>
                      Precio (COP) <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="number"
                      required
                      placeholder="25000"
                      value={dishForm.price}
                      onChange={(e) => setDishForm({ ...dishForm, price: e.target.value })}
                      style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '12px', background: '#090d16', border: '1px solid rgba(255,255,255,0.15)', color: '#ffffff', fontSize: '0.92rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', color: '#e2e8f0', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 700 }}>
                      Categoría
                    </label>
                    <select
                      value={dishForm.category}
                      onChange={(e) => setDishForm({ ...dishForm, category: e.target.value })}
                      style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '12px', background: '#090d16', border: '1px solid rgba(255,255,255,0.15)', color: '#ffffff', fontSize: '0.92rem' }}
                    >
                      {FOOD_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.icon} {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* CARGAR FOTO / VIDEO DESDE ARCHIVOS LOCALES (CLOUDINARY) */}
                <div>
                  <label style={{ display: 'block', color: '#e2e8f0', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 700 }}>
                    Foto o Video del Plato (Archivos Locales o URL)
                  </label>

                  {/* Input de archivo oculto */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileUpload(e.target.files[0]);
                      }
                    }}
                  />

                  {/* Zona de Drop & Carga */}
                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => !uploadingMedia && fileInputRef.current?.click()}
                    style={{
                      border: dragActive ? '2px solid #ea580c' : '2px dashed rgba(249, 115, 22, 0.4)',
                      borderRadius: '14px',
                      padding: '1.25rem 1rem',
                      textAlign: 'center',
                      background: dragActive ? 'rgba(234, 88, 12, 0.15)' : 'rgba(15, 23, 42, 0.6)',
                      cursor: uploadingMedia ? 'not-allowed' : 'pointer',
                      transition: 'all 0.2s ease',
                      marginBottom: '0.75rem',
                    }}
                  >
                    {uploadingMedia ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontSize: '1.8rem', display: 'inline-block', animation: 'spin 1s linear infinite' }}>⏳</span>
                        <span style={{ color: '#ea580c', fontWeight: 800, fontSize: '0.9rem' }}>
                          Subiendo a Cloudinary... {uploadProgress}%
                        </span>
                        <div style={{ width: '100%', maxWidth: '280px', height: '8px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${uploadProgress}%`,
                              height: '100%',
                              backgroundColor: '#ea580c',
                              transition: 'width 0.2s ease-in-out',
                            }}
                          />
                        </div>
                      </div>
                    ) : dishForm.image_url ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', textAlign: 'left' }}>
                          <span style={{ fontSize: '1.5rem' }}>{isVideoUrl(dishForm.image_url) ? '🎥' : '📷'}</span>
                          <div>
                            <span style={{ fontSize: '0.85rem', color: '#4ade80', fontWeight: 700, display: 'block' }}>
                              {isVideoUrl(dishForm.image_url) ? 'Video cargado exitosamente' : 'Imagen cargada exitosamente'}
                            </span>
                            <span style={{ fontSize: '0.73rem', color: '#94a3b8', wordBreak: 'break-all', display: 'block', maxWidth: '300px' }}>
                              {dishForm.image_url}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                          style={{
                            background: 'rgba(249, 115, 22, 0.2)',
                            border: '1px solid #ea580c',
                            color: '#ffedd5',
                            padding: '0.45rem 0.85rem',
                            borderRadius: '8px',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🔄 Cambiar Archivo
                        </button>
                      </div>
                    ) : (
                      <div>
                        <div style={{ fontSize: '1.8rem', marginBottom: '0.2rem' }}>📁 📷 🎥</div>
                        <span style={{ fontSize: '0.9rem', color: '#ffffff', fontWeight: 700, display: 'block' }}>
                          Haz clic o arrastra una Imagen o Video local aquí
                        </span>
                        <span style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '0.2rem', display: 'block' }}>
                          Formatos: JPG, PNG, WebP, MP4, MOV, WebM (Subida direct a Cloudinary)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Opción de pegar URL directa */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <input
                      type="url"
                      placeholder="O pega un enlace directo a la imagen o video (https://...)"
                      value={dishForm.image_url}
                      onChange={(e) => setDishForm({ ...dishForm, image_url: e.target.value })}
                      style={{ flex: 1, padding: '0.75rem 1rem', borderRadius: '10px', background: '#090d16', border: '1px solid rgba(255,255,255,0.15)', color: '#ffffff', fontSize: '0.86rem' }}
                    />
                    {dishForm.image_url && (
                      <button
                        type="button"
                        title="Limpiar URL"
                        onClick={() => setDishForm({ ...dishForm, image_url: '' })}
                        style={{
                          background: 'rgba(239, 68, 68, 0.2)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: '#f87171',
                          padding: '0.75rem 0.9rem',
                          borderRadius: '10px',
                          cursor: 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* BOTONES */}
                <div style={{ display: 'flex', gap: '1rem', marginTop: '0.75rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                  <button
                    type="button"
                    className="btn-action-reject full-width"
                    onClick={() => setIsPublishModalOpen(false)}
                    style={{ padding: '0.9rem', fontSize: '0.95rem' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn-action-approve full-width"
                    disabled={savingDish || uploadingMedia}
                    style={{ background: '#ea580c', borderColor: '#ea580c', padding: '0.9rem', fontSize: '0.95rem', fontWeight: 800 }}
                  >
                    {savingDish ? 'Guardando...' : dishToEdit ? '✓ Guardar Cambios' : '🚀 Publicar Plato'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ORDERS MODAL */}
      {isOrdersModalOpen && (
        <div className="finances-modal-backdrop" onClick={() => setIsOrdersModalOpen(false)}>
          <div className="finances-modal-card" style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
            <div className="finances-modal-header">
              <h3>Pedidos de Comida Recibidos</h3>
              <button className="close-modal-btn" onClick={() => setIsOrdersModalOpen(false)}>✕</button>
            </div>

            <div style={{ marginTop: '1rem', maxHeight: '60vh', overflowY: 'auto' }}>
              {activeOrders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem' }}>
                  <span style={{ fontSize: '2rem', display: 'block', marginBottom: '0.5rem' }}>📦</span>
                  <p style={{ color: '#94a3b8', margin: 0 }}>No hay pedidos registrados por el momento.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {activeOrders.map((order, idx) => (
                    <div key={order.id || idx} style={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span style={{ fontSize: '0.78rem', color: '#ea580c', fontWeight: 700 }}>
                          PEDIDO #{order.id?.toString().slice(-6) || idx + 1} • {order.client?.name || 'Cliente'}
                        </span>
                        <h4 style={{ margin: '0.2rem 0', color: '#ffffff' }}>
                          {order.items?.name || 'Pedido de Comida'}
                        </h4>
                        <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                          {formatPrice(order.total_price || order.total)} • Código Entrega: 🔐 <strong>{order.delivery_code || '8821'}</strong>
                        </span>
                      </div>

                      <span style={{ padding: '0.3rem 0.75rem', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, background: order.status === 'delivered' ? 'rgba(74, 222, 128, 0.2)' : 'rgba(234, 88, 12, 0.2)', color: order.status === 'delivered' ? '#4ade80' : '#ea580c' }}>
                        {order.status === 'delivered' ? 'ENTREGADO' : 'EN PREPARACIÓN'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <LogoutConfirmModal
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
        userName={user?.name || 'Restaurante'}
        roleLabel="Aliado Restaurante"
        loading={loggingOut}
      />
    </div>
  );
}

export default RestaurantDashboard;
