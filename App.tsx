import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useLayoutEffect, useEffect, useRef } from 'react';
import { AuthProvider } from './context/AuthContext';
import { supabase } from './lib/supabase';
import { SettingsProvider } from './context/SettingsContext';

// Carga inmediata: Store principal y widgets siempre visibles
import Store from './Store';
import WhatsAppButton from './components/WhatsAppButton';
import BackToTopButton from './components/BackToTopButton';

// Carga diferida: admin y páginas secundarias (solo se descargan cuando se navega a ellas)
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Products = lazy(() => import('./pages/admin/Products'));
const Stock = lazy(() => import('./pages/admin/Stock'));
const Brands = lazy(() => import('./pages/admin/Brands'));
const Categories = lazy(() => import('./pages/admin/Categories'));
const Seasons = lazy(() => import('./pages/admin/Seasons'));
const Sizes = lazy(() => import('./pages/admin/Sizes'));
const Images = lazy(() => import('./pages/admin/Images'));
const Promotions = lazy(() => import('./pages/admin/Promotions'));
const GiftCards = lazy(() => import('./pages/admin/GiftCards'));
const Orders = lazy(() => import('./pages/admin/Orders'));
const Customers = lazy(() => import('./pages/admin/Customers'));
const Settings = lazy(() => import('./pages/admin/Settings'));
const ProductOrder = lazy(() => import('./pages/admin/ProductOrder'));
const BrandImages = lazy(() => import('./pages/admin/BrandImages'));
const BrandBanners = lazy(() => import('./pages/admin/BrandBanners'));
const UltimosIngresos = lazy(() => import('./pages/admin/UltimosIngresos'));
const AdminAnticipoSS27 = lazy(() => import('./pages/admin/AnticipoSS27'));
const AdminInstagram = lazy(() => import('./pages/admin/Instagram'));
const AdminBioLinks = lazy(() => import('./pages/admin/BioLinks'));
const LinksPage = lazy(() => import('./pages/LinksPage'));
const BrandsPage = lazy(() => import('./pages/BrandPage'));
const FuturistPreview = lazy(() => import('./pages/FuturistPreview'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const Arrepentimiento = lazy(() => import('./pages/Arrepentimiento'));
const ComoComprar = lazy(() => import('./pages/ComoComprar'));
const EnviosYSeguimiento = lazy(() => import('./pages/EnviosYSeguimiento'));
const PreguntasFrecuentes = lazy(() => import('./pages/PreguntasFrecuentes'));
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'));
const GiftCardPage = lazy(() => import('./pages/GiftCardPage'));
const SaleLastChance = lazy(() => import('./pages/SaleLastChance'));
const AnticipoSS27 = lazy(() => import('./pages/AnticipoSS27'));
const OutletMaintenance = lazy(() => import('./pages/OutletMaintenance'));

const ScrollToTop = () => {
  const location = useLocation();
  const prevPathRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    // Abrir/cerrar la ficha de un producto cambia la URL entre "/" y
    // "/producto/:sku", pero es la misma página de la tienda con un modal:
    // no se vuelve arriba, así el cliente sigue donde estaba mirando.
    const isStorePath = (p: string) => p === '/' || p.startsWith('/producto/');
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;
    if (prevPath !== null && isStorePath(prevPath) && isStorePath(location.pathname)) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.querySelector('.admin-content')?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);
  return null;
};

// Contador de visitas propio (se ve en el Dashboard del admin). Cada página
// cuenta una vez por sesión del navegador, así abrir/cerrar un producto no
// infla los números. El visitante se identifica con un id anónimo aleatorio.
const VisitTracker = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/admin')) return;
    // Solo el sitio real: las pruebas en localhost usan la misma base y no deben contar.
    if (!['multibrandrosario.com', 'www.multibrandrosario.com'].includes(window.location.hostname)) return;
    try {
      const seen: string[] = JSON.parse(sessionStorage.getItem('mb_seen_paths') || '[]');
      if (seen.includes(pathname)) return;
      sessionStorage.setItem('mb_seen_paths', JSON.stringify([...seen, pathname]));

      let visitorId = localStorage.getItem('mb_visitor_id');
      if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem('mb_visitor_id', visitorId);
      }

      const referrer = document.referrer && !document.referrer.startsWith(window.location.origin)
        ? document.referrer.slice(0, 300)
        : null;

      supabase
        .from('page_views')
        .insert({ path: pathname.slice(0, 300), visitor_id: visitorId, referrer })
        .then(() => {}, () => {});
    } catch {
      // Sin storage (modo privado estricto, etc.): simplemente no se cuenta.
    }
  }, [pathname]);
  return null;
};

// Muestra widgets solo en páginas públicas
const PublicFloatingWidgets = () => {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin') || pathname === '/links') return null;
  return (
    <>
      <WhatsAppButton />
      <BackToTopButton />
    </>
  );
};

// Fallback mientras se carga un chunk diferido
const PageLoader = () => (
  <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center">
    <div className="w-8 h-8 border-2 border-[#E5D5C5] border-t-[#DCDCDC] rounded-full animate-spin" />
  </div>
);

const App: React.FC = () => {
  return (
    <AuthProvider>
      <SettingsProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <ScrollToTop />
        <VisitTracker />
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Public Store Route */}
            <Route path="/" element={<Store />} />
            <Route path="/producto/:sku" element={<Store />} />
            <Route path="/marcas" element={<BrandsPage />} />
            <Route path="/preview" element={<FuturistPreview />} />
            <Route path="/politicas-de-privacidad" element={<PrivacyPolicy />} />
            <Route path="/arrepentimiento" element={<Arrepentimiento />} />
            <Route path="/como-comprar" element={<ComoComprar />} />
            <Route path="/envios" element={<EnviosYSeguimiento />} />
            <Route path="/preguntas-frecuentes" element={<PreguntasFrecuentes />} />
            <Route path="/gift-cards" element={<GiftCardPage />} />
            <Route path="/sale" element={<SaleLastChance />} />
            <Route path="/anticipo-ss27" element={<AnticipoSS27 />} />
            <Route path="/outlet" element={<OutletMaintenance />} />
            <Route path="/links" element={<LinksPage />} />
            <Route path="/orden/exito" element={<OrderSuccess />} />
            <Route path="/orden/pendiente" element={<OrderSuccess />} />

            {/* Admin Login */}
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/login/*" element={<Navigate to="/admin/login" replace />} />

            {/* Admin Routes (Protected) */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="productos" element={<Products />} />
              <Route path="stock" element={<Stock />} />
              <Route path="marcas" element={<Brands />} />
              <Route path="categorias" element={<Categories />} />
              <Route path="temporadas" element={<Seasons />} />
              <Route path="talles" element={<Sizes />} />
              <Route path="promociones" element={<Promotions />} />
              <Route path="imagenes" element={<Images />} />
              <Route path="gift-cards" element={<GiftCards />} />
              <Route path="pedidos" element={<Orders />} />
              <Route path="clientes" element={<Customers />} />
              <Route path="configuracion" element={<Settings />} />
              <Route path="orden-productos" element={<ProductOrder />} />
              <Route path="ultimos-ingresos" element={<UltimosIngresos />} />
              <Route path="anticipo-ss27" element={<AdminAnticipoSS27 />} />
              <Route path="imagenes-marcas" element={<BrandImages />} />
              <Route path="banners-marcas" element={<BrandBanners />} />
              <Route path="instagram" element={<AdminInstagram />} />
              <Route path="link-en-bio" element={<AdminBioLinks />} />
            </Route>
          </Routes>
        </Suspense>
        <PublicFloatingWidgets />
      </BrowserRouter>
      </SettingsProvider>
    </AuthProvider>
  );
};

export default App;
