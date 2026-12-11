
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate, useSearchParams, useParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import BrandMarquee from './components/BrandMarquee';
import ProductCard from './components/ProductCard';
import ProductBadges from './components/ProductBadges';
import CartDrawer from './components/CartDrawer';
import FavoritesDrawer from './components/FavoritesDrawer';
import PopularDrawer from './components/PopularDrawer';
import ProductDetail from './components/ProductDetail';
// import { PRODUCTS } from './constants'; // Removed static products
// ... (previous imports)
import { getAllProducts, getBrands, getCategories, getLastSyncDate, getProductBySku } from './lib/admin'; // Import DB function
import { supabase } from './lib/supabase';
import { createOrder } from './lib/orders';
import { mapProductsToUI, compareStoreProducts, getStoreTier, spreadSimilarProducts, orderNewArrivals, collapseColorSiblings, arrangeBrandRows, isWinterProduct } from './lib/products';
import { usePageSEO, toTitleCase, plainDescription, BRAND_SEO_LINES, setPageJsonLd, SITE_URL } from './lib/seo';
import { Product, CartItem } from './types';
import { Filter, Loader, X, Ruler, Trash2, Tag, Search, Users, Mail, Phone, MapPin, HelpCircle, ShoppingBag, Instagram, ShieldCheck, ChevronLeft, ChevronRight, Flame, Truck, RefreshCw, CreditCard, ArrowRight } from 'lucide-react';
import CheckoutModal from './components/CheckoutModal';
import CustomerAuthModal from './components/CustomerAuthModal';
import OrderSuccessModal from './components/OrderSuccessModal';
import { SIZE_ORDER, sortSizes } from './lib/constants';
import NewsletterModal from './components/NewsletterModal';
import { useAuth } from './context/AuthContext';
import { useSettings } from './context/SettingsContext';
import StoreLocationsModal from './components/StoreLocationsModal';
import BrandBannerCarousel from './components/BrandBannerCarousel';

// Categorías que no deben aparecer en navegación, filtros ni en la grilla general
// Categorías que no deben aparecer en navegación, filtros ni en la grilla general (Antiguo, ahora se usa el campo is_active de la DB)
const EXCLUDED_CATS: string[] = ['cafeteria', 'cafetería'];

const Store: React.FC = () => {
    const [cart, setCart] = useState<CartItem[]>([]);
    const [isCartOpen, setIsCartOpen] = useState(false);
    const [favorites, setFavorites] = useState<string[]>([]);
    const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
    const [isPopularOpen, setIsPopularOpen] = useState(false);
    const [isAuthOpen, setIsAuthOpen] = useState(false);
    const [customer, setCustomer] = useState<{ email: string; name: string } | null>(null);
    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';
    const [isLocationsOpen, setIsLocationsOpen] = useState(false);
    const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { sku: skuParam } = useParams<{ sku?: string }>();
    const { settings } = useSettings();

    // Los filtros (marca, género, categoría, orden) viven en la query string:
    // se conservan al abrir y cerrar un producto para volver a la misma vista.
    const filtersQuery = () => {
        const qs = searchParams.toString();
        return qs ? `?${qs}` : '';
    };

    const openProduct = (product: Product) => {
        setSelectedProduct(product);
        if (product.sku) {
            navigate(`/producto/${product.sku}${filtersQuery()}`, { replace: true });
        }
    };

    // Abrir otro color del mismo artículo desde la ficha de producto
    const openProductBySku = async (sku: string) => {
        const found = products.find(p => p.sku === sku);
        if (found) { openProduct(found); return; }
        try {
            const dbProd = await getProductBySku(sku);
            if (dbProd) openProduct(mapProductsToUI([dbProd])[0]);
        } catch (err) {
            console.error('Error abriendo el color seleccionado:', err);
        }
    };

    const closeProduct = () => {
        setSelectedProduct(null);
        navigate(`/${filtersQuery()}`, { replace: true, preventScrollReset: true });
    };

    useEffect(() => {
        try {
            const storedFavorites = localStorage.getItem('shams_favorites');
            if (storedFavorites) {
                setFavorites(JSON.parse(storedFavorites));
            }
            const storedCustomer = localStorage.getItem('shams_customer');
            if (storedCustomer) {
                setCustomer(JSON.parse(storedCustomer));
            }
        } catch (e) {
            console.error('Failed to load favorites', e);
        }
    }, []);

    const toggleFavorite = (productId: string) => {
        setFavorites(prev => {
            const next = prev.includes(productId)
                ? prev.filter(id => id !== productId)
                : [...prev, productId];
            try {
                localStorage.setItem('shams_favorites', JSON.stringify(next));
            } catch (e) {
                console.error('Failed to save favorites', e);
            }
            return next;
        });
    };

    // Filtros sincronizados con la URL
    const selectedBrand = searchParams.get('marca');
    const selectedGender = searchParams.get('genero');
    const selectedCategory = searchParams.get('categoria');

    const selectedOrder = searchParams.get('orden');

    const brandsScrollRef = useRef<HTMLDivElement>(null);
    const [brandsScrollPos, setBrandsScrollPos] = useState(0);
    const saleScrollRef = useRef<HTMLDivElement>(null);
    const [saleScrollPos, setSaleScrollPos] = useState(0);
    const salePausedRef = useRef(false);
    const salePauseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Pausa el auto-scroll del carrusel de Sale ante cualquier interacción del
    // usuario (tocar/arrastrar, flechas) y lo retoma solo tras un rato quieto.
    const pauseSaleAutoScroll = () => {
        salePausedRef.current = true;
        if (salePauseTimeoutRef.current) clearTimeout(salePauseTimeoutRef.current);
        salePauseTimeoutRef.current = setTimeout(() => { salePausedRef.current = false; }, 1800);
    };

    // Mismo patrón que el carrusel de Sale, para "Nuestros Elegidos" (debajo del Hero).
    const picksScrollRef = useRef<HTMLDivElement>(null);
    const [picksScrollPos, setPicksScrollPos] = useState(0);
    const picksPausedRef = useRef(false);
    const picksPauseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pausePicksAutoScroll = () => {
        picksPausedRef.current = true;
        if (picksPauseTimeoutRef.current) clearTimeout(picksPauseTimeoutRef.current);
        picksPauseTimeoutRef.current = setTimeout(() => { picksPausedRef.current = false; }, 1800);
    };

    // Los carruseles se desmontan al entrar a una marca/filtro y se vuelven a
    // montar al volver a la home: el auto-scroll se engancha al elemento actual
    // (callback ref + estado), no a uno viejo que ya no está en la página.
    const [saleScrollEl, setSaleScrollEl] = useState<HTMLDivElement | null>(null);
    const setSaleScrollNode = useCallback((el: HTMLDivElement | null) => {
        (saleScrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        setSaleScrollEl(el);
    }, []);
    const [picksScrollEl, setPicksScrollEl] = useState<HTMLDivElement | null>(null);
    const setPicksScrollNode = useCallback((el: HTMLDivElement | null) => {
        (picksScrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        setPicksScrollEl(el);
    }, []);

    const [isBrandFilterOpen, setIsBrandFilterOpen] = useState(false);
    const [isSizeFilterOpen, setIsSizeFilterOpen] = useState(false);
    const [isCategoryFilterOpen, setIsCategoryFilterOpen] = useState(false);
    const [isGenderFilterOpen, setIsGenderFilterOpen] = useState(false);
    const [selectedSize, setSelectedSize] = useState<string | null>(null);
    const [availableSizes, setAvailableSizes] = useState<string[]>([]);
    const [isOrderFilterOpen, setIsOrderFilterOpen] = useState(false);

    // Paginado "cargar más": la grilla no muestra toda la colección de una, para
    // que el footer sea alcanzable y la carga inicial sea más liviana.
    const PRODUCTS_PAGE_SIZE = 24;
    const [visibleProductsCount, setVisibleProductsCount] = useState(PRODUCTS_PAGE_SIZE);
    // Productos por fila de la grilla (lg:grid-cols-4, si no 2): para armar las
    // filas por marca.
    const [gridCols, setGridCols] = useState(() => (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches ? 4 : 2));
    useEffect(() => {
        const mq = window.matchMedia?.('(min-width: 1024px)');
        if (!mq) return;
        const update = () => setGridCols(mq.matches ? 4 : 2);
        mq.addEventListener?.('change', update);
        return () => mq.removeEventListener?.('change', update);
    }, []);
    // Solo en colecciones filtradas (marca/categoría/género/búsqueda/descuento):
    // este centinela dispara la carga automática al acercarse al final, sin
    // botón. En la home "TODA LA COLECCIÓN" sigue siendo manual (a pedido).
    const autoLoadSentinelRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = autoLoadSentinelRef.current;
        if (!el) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) {
                setVisibleProductsCount(v => v + PRODUCTS_PAGE_SIZE);
            }
        }, { rootMargin: '600px' });
        observer.observe(el);
        return () => observer.disconnect();
    });
    const [availableCategories, setAvailableCategories] = useState<string[]>([]);
    const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [footerEmail, setFooterEmail] = useState('');
    const [footerSubStatus, setFooterSubStatus] = useState<'idle' | 'loading' | 'success'>('idle');
    const [footerBirthDay, setFooterBirthDay] = useState('');
    const [footerBirthMonth, setFooterBirthMonth] = useState('');
    const [successOrderData, setSuccessOrderData] = useState<{
        order: any;
        bankDetails: any;
        whatsappNumber: string;
        whatsappMsg: string;
    } | null>(null);

    const [products, setProducts] = useState<Product[]>([]);

    // SEO: título y descripción dinámicos según el producto abierto o el filtro
    // activo, para que cada ficha y cada combinación (marca, categoría, género)
    // pueda posicionar por su cuenta.
    usePageSEO(useMemo(() => {
        if (selectedProduct?.sku) {
            const brand = toTitleCase(selectedProduct.brand || '');
            const name = toTitleCase(selectedProduct.name || '');
            const text = plainDescription(selectedProduct.description);
            return {
                title: `${name} — ${brand} en Rosario | Multibrand`,
                description: text
                    ? `${name} de ${brand}. ${text}`.slice(0, 155)
                    : `Comprá ${name} de ${brand} en Multibrand Rosario. Envío a todo el país, cuotas y precio especial por transferencia.`,
                path: `/producto/${selectedProduct.sku}`,
                image: selectedProduct.image,
            };
        }
        if (selectedBrand) {
            const brand = toTitleCase(selectedBrand);
            return {
                title: `${brand} en Rosario${BRAND_SEO_LINES[selectedBrand.toUpperCase()] ? ` — ${BRAND_SEO_LINES[selectedBrand.toUpperCase()]}` : ''} | Multibrand`,
                description: `Comprá ${brand} en Rosario, en Multibrand (Córdoba 1543): envío a todo el país, cuotas y precio especial por transferencia.`,
                // Misma forma que el sitemap (nombre de la marca como está en la base),
                // así ?marca=HUNTER y ?marca=Hunter cuentan como una sola página.
                path: `/?marca=${encodeURIComponent(products.find(p => p.brand?.toLowerCase() === selectedBrand.toLowerCase())?.brand || selectedBrand)}`,
            };
        }
        if (selectedCategory) {
            const categoryLabel = selectedCategory.toLowerCase() === 'cafeteria' ? 'Speciality Coffee' : selectedCategory;
            return {
                title: `${categoryLabel} en Rosario | Multibrand`,
                description: `${categoryLabel} en Multibrand Rosario. Perramus, Hunter, Nautica y más marcas, con envío a todo el país.`,
            };
        }
        if (selectedGender) {
            return {
                title: `Moda ${selectedGender} Rosario — Perramus, Hunter, Nautica | Multibrand`,
                description: `Ropa y accesorios de ${selectedGender.toLowerCase()}: Perramus, Hunter, Nautica y más marcas en Multibrand Rosario.`,
            };
        }
        return {
            title: 'Perramus Rosario | Perramus, Hunter, Nautica — Córdoba 1543',
            description: 'Tienda multimarca en Rosario: Perramus, Hunter, Nautica y más. Camperas, botas y accesorios premium con envíos a todo el país. Precios en pesos argentinos.',
            path: '/',
        };
    }, [selectedBrand, selectedCategory, selectedGender, selectedProduct, products]));

    // Ficha de producto para Google (precio, stock, marca, fotos).
    useEffect(() => {
        const p: any = selectedProduct;
        if (!p?.sku) { setPageJsonLd(null); return; }
        const inStock = (p.variants || []).some((v: any) => !v.has_defect && Number(v.stock) > 0);
        setPageJsonLd({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: toTitleCase(p.name || ''),
            sku: p.sku,
            brand: { '@type': 'Brand', name: toTitleCase(p.brand || '') },
            description: plainDescription(p.description) || undefined,
            image: (p.images && p.images.length ? p.images : [p.image]).slice(0, 5),
            url: `${SITE_URL}/producto/${p.sku}`,
            offers: {
                '@type': 'Offer',
                priceCurrency: 'ARS',
                price: p.price,
                availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                url: `${SITE_URL}/producto/${p.sku}`,
                seller: { '@type': 'Organization', name: 'Multibrand Rosario' },
            },
        });
        return () => setPageJsonLd(null);
    }, [selectedProduct]);

    // Auto-scroll lento del carrusel de "Nuestros Elegidos en Sale", con loop
    // al llegar al final. Usa scrollLeft nativo (no una animación CSS) para
    // convivir con el arrastre táctil real del usuario en el celular.
    useEffect(() => {
        const el = saleScrollEl;
        if (!el) return;

        const handleStart = () => {
            salePausedRef.current = true;
            if (salePauseTimeoutRef.current) clearTimeout(salePauseTimeoutRef.current);
        };
        const handleEnd = () => pauseSaleAutoScroll();

        el.addEventListener('touchstart', handleStart, { passive: true });
        el.addEventListener('touchend', handleEnd, { passive: true });
        el.addEventListener('mousedown', handleStart);
        window.addEventListener('mouseup', handleEnd);

        const intervalId = setInterval(() => {
            if (salePausedRef.current) return;
            if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) {
                el.scrollLeft = 0;
            } else {
                el.scrollLeft += 1;
            }
        }, 30);

        return () => {
            clearInterval(intervalId);
            if (salePauseTimeoutRef.current) clearTimeout(salePauseTimeoutRef.current);
            el.removeEventListener('touchstart', handleStart);
            el.removeEventListener('touchend', handleEnd);
            el.removeEventListener('mousedown', handleStart);
            window.removeEventListener('mouseup', handleEnd);
        };
    }, [saleScrollEl]);

    // Auto-scroll del carrusel "Nuestros Elegidos" (debajo del Hero) — mismo mecanismo que el de Sale.
    useEffect(() => {
        const el = picksScrollEl;
        if (!el) return;

        const handleStart = () => {
            picksPausedRef.current = true;
            if (picksPauseTimeoutRef.current) clearTimeout(picksPauseTimeoutRef.current);
        };
        const handleEnd = () => pausePicksAutoScroll();

        el.addEventListener('touchstart', handleStart, { passive: true });
        el.addEventListener('touchend', handleEnd, { passive: true });
        el.addEventListener('mousedown', handleStart);
        window.addEventListener('mouseup', handleEnd);

        const intervalId = setInterval(() => {
            if (picksPausedRef.current) return;
            if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) {
                el.scrollLeft = 0;
            } else {
                el.scrollLeft += 1;
            }
        }, 30);

        return () => {
            clearInterval(intervalId);
            if (picksPauseTimeoutRef.current) clearTimeout(picksPauseTimeoutRef.current);
            el.removeEventListener('touchstart', handleStart);
            el.removeEventListener('touchend', handleEnd);
            el.removeEventListener('mousedown', handleStart);
            window.removeEventListener('mouseup', handleEnd);
        };
    }, [picksScrollEl]);

    const [brands, setBrands] = useState<any[]>([]);
    const [quickDiscountBrands, setQuickDiscountBrands] = useState<{ brand: string; bestDiscount: number; image: string; count: number }[]>([]);

    const [categoriesByGender, setCategoriesByGender] = useState<{ Mujer: any[], Hombre: any[] }>({ Mujer: [], Hombre: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);


    const [isProductDeepLinkLoading, setIsProductDeepLinkLoading] = useState(!!skuParam);

    // Deep-linking: Handle deep links when SKU is in URL (instant load)
    useEffect(() => {
        if (!skuParam) {
            setIsProductDeepLinkLoading(false);
            return;
        }
        
        // Si ya está cargado en el catálogo global (por ejemplo, desde caché), lo usamos de ahí
        if (products.length > 0) {
            const foundInCatalog = products.find(p => p.sku === skuParam);
            if (foundInCatalog) {
                console.log("Direct-link: Encontrado en catálogo local/caché", skuParam);
                setSelectedProduct(foundInCatalog);
                setIsProductDeepLinkLoading(false);
                return;
            }
        }

        // Si no está, lo buscamos específicamente por SKU de forma inmediata
        async function fetchDeepLinkedProduct() {
            console.log("Direct-link: Iniciando búsqueda en base de datos para SKU:", skuParam);
            setIsProductDeepLinkLoading(true);
            try {
                const dbProd = await getProductBySku(skuParam!);
                if (dbProd) {
                    console.log("Direct-link: Producto encontrado en DB:", dbProd.name);
                    const mapped = mapProductsToUI([dbProd]);
                    const productToInject = mapped[0];

                    // Validar que no sea un producto de prueba
                    const isTestProduct = productToInject.name?.toLowerCase().includes('prueba') || productToInject.name?.toLowerCase().includes('test');
                    if (isTestProduct) {
                        console.warn("Direct-link: Intento de acceder a producto de prueba bloqueado.");
                        navigate('/', { replace: true });
                        setIsProductDeepLinkLoading(false);
                        return;
                    }

                    setSelectedProduct(productToInject);

                    
                    // Inyectar el producto en el estado global para que no aparezca "vacío" el fondo
                    setProducts(prev => {
                        if (prev.some(p => p.id === productToInject.id)) return prev;
                        return [productToInject, ...prev];
                    });
                } else {
                    console.warn("Direct-link: Producto no encontrado en DB para SKU:", skuParam);
                    // Si no existe, limpiamos la URL y dejamos que cargue la tienda normalmente
                    navigate('/', { replace: true });
                }
            } catch (err) {
                console.error("Direct-link: Error fetching product:", err);
            } finally {
                setIsProductDeepLinkLoading(false);
            }
        }

        fetchDeepLinkedProduct();
    }, [skuParam]); // SÓLO depende de skuParam para evitar bucles al inyectar productos

    // Load products, brands and categories from Supabase
    useEffect(() => {
        let isMounted = true;
        const timeout = setTimeout(() => {
            if (isMounted && loading) {
                console.warn("Store: [TIMEOUT] Carga lenta detectada.");
                setError(null); // No mostramos error, dejamos que siga intentando o use caché
                setLoading(false);
            }
        }, 8000); // 8s margin (much shorter)

        async function fetchRemainingData(offset = 100, lastSyncTs = 0) {
            if (!isMounted) return;
            try {
                const CHUNK_SIZE = 250;

                // Carga paralela: dispara 4 chunks al mismo tiempo para llegar rápido a todos los productos
                const mergeChunk = (mappedChunk: any[]) => {
                    if (!mappedChunk.length || !isMounted) return;
                    setProducts(prev => {
                        const prevMap = new Map(prev.map(p => [p.id, p]));
                        const freshMap = new Map(mappedChunk.map(x => [x.id, x]));
                        let changed = false;
                        // Se compara el producto completo: antes solo se miraba la foto
                        // principal/stock/precio, y fotos nuevas de galería, temporada o
                        // marcas de curaduría quedaban congeladas en la caché del navegador.
                        const updated = prev.map(p => {
                            const fresh = freshMap.get(p.id);
                            if (fresh && JSON.stringify(fresh) !== JSON.stringify(p)) {
                                changed = true;
                                return fresh;
                            }
                            return p;
                        });
                        const newOnes = mappedChunk.filter(p => !prevMap.has(p.id));
                        if (newOnes.length > 0) { changed = true; updated.push(...newOnes); }
                        return changed ? updated : prev;
                    });
                };

                // Lanzar los primeros 4 chunks en paralelo (cubre hasta producto ~1100)
                const offsets = [offset, offset + CHUNK_SIZE, offset + CHUNK_SIZE * 2, offset + CHUNK_SIZE * 3];
                const results = await Promise.all(
                    offsets.map(o => getAllProducts(1, CHUNK_SIZE, '', o, true, lastSyncTs).catch(() => ({ products: [], count: 0 })))
                );
                results.forEach(r => mergeChunk(mapProductsToUI(r.products || [])));

                // Si hay más de 1100 productos, seguir cargando secuencialmente
                const maxParallelOffset = offset + CHUNK_SIZE * 4;
                let currentOffset = maxParallelOffset;
                let hasMore = results.some(r => (r.products || []).length === CHUNK_SIZE);
                while (hasMore && isMounted) {
                    const { products: chunk } = await getAllProducts(1, CHUNK_SIZE, '', currentOffset, true, lastSyncTs);
                    if (!chunk || chunk.length === 0) { hasMore = false; break; }
                    mergeChunk(mapProductsToUI(chunk));
                    currentOffset += CHUNK_SIZE;
                    await new Promise(r => setTimeout(r, 50));
                }
                console.log("Carga completa del catálogo finalizada.");

                // Actualizar caché al final del barrido completo
                setProducts(current => {
                    try { localStorage.setItem('shams_products_v20', JSON.stringify(current)); localStorage.setItem('shams_cache_ts_v9', Date.now().toString()); } catch {}
                    return current;
                });

            } catch (error) {
                console.error('Error fetching background data:', error);
            }
        }

        async function fetchInitialData(retries = 3) {
            if (!isMounted) return;

            // Limpiar versiones viejas del caché para liberar espacio
            ['v1','v2','v3','v4','v5','v6'].forEach(v => {
                localStorage.removeItem(`shams_products_${v}`);
                localStorage.removeItem(`shams_cache_ts_${v}`);
            });
            localStorage.removeItem('shams_products_v19');

            try {
                setLoading(true);

                const CACHE_TTL = 60 * 60 * 1000;

                // Mostrar caché INMEDIATAMENTE sin esperar red
                try {
                    const cachedTs = localStorage.getItem('shams_cache_ts_v9');
                    const cachedTsNum = cachedTs ? parseInt(cachedTs) : 0;
                    const cachedProducts = JSON.parse(localStorage.getItem('shams_products_v20') || '[]');
                    const cachedBrands = JSON.parse(localStorage.getItem('shams_brands_v7') || '[]');
                    const cachedCategories = JSON.parse(localStorage.getItem('shams_categories_v7') || '[]');

                    if (cachedProducts.length > 0) {
                        setBrands(cachedBrands);
                        const mujerParent = cachedCategories.find((c: any) => c.name === 'MUJER');
                        const hombreParent = cachedCategories.find((c: any) => c.name === 'HOMBRE');
                        setCategoriesByGender({
                            Mujer: cachedCategories.filter((c: any) => c.parent_id === mujerParent?.id),
                            Hombre: cachedCategories.filter((c: any) => c.parent_id === hombreParent?.id)
                        });
                        setAvailableCategories(Array.from(new Set(cachedCategories.filter((c: any) => c.parent_id !== null).map((c: any) => c.name))));
                        setProducts(cachedProducts);
                        setLoading(false);
                        clearTimeout(timeout);

                        // Actualizar is_featured desde la DB sin esperar el sync completo
                        supabase
                            .from('products')
                            .select('id, is_featured')
                            .eq('is_published', true)
                            .then(({ data: featuredData }) => {
                                if (!featuredData || !isMounted) return;
                                const featuredSet = new Map(featuredData.map((p: any) => [p.id, p.is_featured]));
                                setProducts(prev => {
                                    let changed = false;
                                    const updated = prev.map(p => {
                                        const dbFeatured = featuredSet.get(p.id);
                                        if (dbFeatured !== undefined && dbFeatured !== p.is_featured) {
                                            changed = true;
                                            return { ...p, is_featured: dbFeatured };
                                        }
                                        return p;
                                    });
                                    return changed ? updated : prev;
                                });
                            });

                        // Validar en background si el caché sigue vigente
                        if ((Date.now() - cachedTsNum) < CACHE_TTL) {
                            const lastSyncStr = await getLastSyncDate();
                            const lastSyncTs = lastSyncStr ? (isNaN(Number(lastSyncStr)) ? new Date(lastSyncStr).getTime() : parseInt(lastSyncStr)) : 0;
                            if (cachedTsNum >= lastSyncTs) {
                                // Caché vigente y sin cambios en la DB — no recargar
                                return;
                            }
                            // Hubo un sync más reciente que el caché — recargar en background
                            setTimeout(() => fetchRemainingData(0, lastSyncTs), 500);
                            return;
                        }
                        // Caché expirado: recargar en background silencioso
                        const lastSyncStr2 = await getLastSyncDate();
                        const lastSyncTs2 = lastSyncStr2 ? (isNaN(Number(lastSyncStr2)) ? new Date(lastSyncStr2).getTime() : parseInt(lastSyncStr2)) : 0;
                        setTimeout(() => fetchRemainingData(0, lastSyncTs2), 100);
                        return;
                    }
                } catch (e) {
                    console.warn('Error reading cache:', e);
                }

                // Sin caché: cargar desde red en paralelo (lastSyncDate no bloquea la carga de productos)
                const [productsRes, brandsRes, categoriesRes, lastSyncStr] = await Promise.all([
                    getAllProducts(1, 250, '', 0, true, 0),
                    getBrands(0),
                    getCategories(0),
                    getLastSyncDate().catch(() => null)
                ]);
                const lastSyncTs = lastSyncStr ? (isNaN(Number(lastSyncStr)) ? new Date(lastSyncStr).getTime() : parseInt(lastSyncStr)) : 0;

                const dbProducts = productsRes.products || [];
                const dbBrands = brandsRes || [];
                const dbCategories = categoriesRes || [];

                if (!isMounted) return;

                setBrands(dbBrands);
                const mujerParent = dbCategories.find((c: any) => c.name === 'MUJER');
                const hombreParent = dbCategories.find((c: any) => c.name === 'HOMBRE');

                setCategoriesByGender({
                    Mujer: dbCategories.filter((c: any) => c.parent_id === mujerParent?.id && !EXCLUDED_CATS.includes(c.name?.toLowerCase().trim())),
                    Hombre: dbCategories.filter((c: any) => c.parent_id === hombreParent?.id && !EXCLUDED_CATS.includes(c.name?.toLowerCase().trim()))
                });

                const allCategories = Array.from(new Set(dbCategories.filter((c: any) => c.parent_id !== null && !EXCLUDED_CATS.includes(c.name?.toLowerCase().trim())).map((c: any) => c.name?.trim()))).filter(Boolean) as string[];
                setAvailableCategories(allCategories);

                const sortedProducts = mapProductsToUI(dbProducts);
                setProducts(sortedProducts);
                
                try {
                    localStorage.setItem('shams_products_v20', JSON.stringify(sortedProducts));
                    localStorage.setItem('shams_brands_v7', JSON.stringify(dbBrands));
                    localStorage.setItem('shams_categories_v7', JSON.stringify(dbCategories));
                    localStorage.setItem('shams_cache_ts_v9', Date.now().toString());
                } catch {}

                setLoading(false);
                clearTimeout(timeout);
                setTimeout(() => fetchRemainingData(250, lastSyncTs), 300);

            } catch (error: any) {
                console.error('Error fetching data:', error);
                if (isMounted) setError(error.message);
            } finally {
                if (isMounted) setLoading(false);
            }
        }

        fetchInitialData();
        return () => { isMounted = false; clearTimeout(timeout); };
    }, []);

    const activeBrandNames = useMemo(() => new Set(
        (brands || [])
            .filter((brand: any) => brand?.is_active !== false)
            .map((brand: any) => brand?.name?.trim().toLowerCase())
            .filter(Boolean)
    ), [brands]);

    // Consulta para marcas con descuento — se difiere 2s para no competir con la carga inicial
    useEffect(() => {
        const timer = setTimeout(() => {
        supabase
            .from('products')
            .select('price, sale_price, brand:brands(name, is_active), images:product_images(url, is_primary, sort_order)')
            .eq('is_published', true)
            .eq('is_active', true)
            .not('sale_price', 'is', null)
            .gt('sale_price', 0)
            .then(({ data }) => {
                if (!data) return;
                const map = new Map<string, { brand: string; bestDiscount: number; image: string; count: number }>();
                data.forEach((p: any) => {
                    const brandName = p.brand?.name?.trim();
                    if (!brandName || p.brand?.is_active === false || !p.price || !p.sale_price || p.sale_price >= p.price) return;
                    const discountPct = Math.round((p.price - p.sale_price) / p.price * 100);
                    if (discountPct < 5) return;
                    const img = p.images?.find((i: any) => i.is_primary)?.url || p.images?.sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))[0]?.url;
                    if (!img || img.includes('placeholder') || img.includes('No+Image')) return;
                    if (!activeBrandNames.has(brandName.toLowerCase())) return;
                    const existing = map.get(brandName);
                    if (!existing) {
                        map.set(brandName, { brand: brandName, bestDiscount: discountPct, image: img, count: 1 });
                    } else {
                        map.set(brandName, {
                            brand: brandName,
                            bestDiscount: Math.max(existing.bestDiscount, discountPct),
                            image: discountPct > existing.bestDiscount ? img : existing.image,
                            count: existing.count + 1
                        });
                    }
                });
                const result = Array.from(map.values())
                    .filter(b => b.count >= 1)
                    .sort((a, b) => b.bestDiscount - a.bestDiscount)
                    .slice(0, 12);
                setQuickDiscountBrands(result);
            });
        }, 2000);
        return () => clearTimeout(timer);
    }, [activeBrandNames]);

    // Scroll al inicio cuando cambian los filtros principales
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
    }, [selectedCategory, selectedBrand, selectedGender]);

    // Reiniciar el paginado "cargar más" cada vez que cambia cualquier filtro,
    // para que la nueva colección arranque mostrando la primera tanda.
    useEffect(() => {
        setVisibleProductsCount(PRODUCTS_PAGE_SIZE);
    }, [selectedCategory, selectedBrand, selectedGender, searchQuery, selectedSize, selectedOrder]);

    // Handle openFilter URL parameter (from Navbar or other links)
    useEffect(() => {
        const openFilter = searchParams.get('openFilter');
        if (openFilter === 'categoria') {
            setIsCategoryFilterOpen(true);
            setIsBrandFilterOpen(false);
            setIsSizeFilterOpen(false);
            setIsGenderFilterOpen(false);
            setIsOrderFilterOpen(false);

            const newParams = new URLSearchParams(searchParams);
            newParams.delete('openFilter');
            navigate(`/?${newParams.toString()}#new`, { replace: true });
        }
    }, [searchParams, navigate]);

    // Extract available sizes from products - Filtered by current gender selection
    useEffect(() => {
        if (products.length > 0) {
            const sizes = new Set<string>();

            // Filter products to extract sizes only from the current gender if one is selected
            const relevantProducts = products.filter(p =>
                !selectedGender ||
                p.features?.includes(selectedGender) ||
                p.features?.some(f => f?.toLowerCase() === selectedGender?.toLowerCase())
            );

            relevantProducts.forEach(p => {
                p.variants?.forEach(v => {
                    if (v.stock > 0 && v.size) {
                        sizes.add(v.size.toUpperCase().trim());
                    }
                });
            });

            const sortedSizes = Array.from(sizes).sort(sortSizes);
            setAvailableSizes(sortedSizes);
        }
    }, [products, selectedGender]);

    // Calculate available genders for the selected brand
    const availableGendersForBrand = React.useMemo(() => {
        if (!selectedBrand) return ['Hombre', 'Mujer', 'Unisex'];

        const genders = new Set<string>();
        products.forEach(p => {
            if (p.brand?.toLowerCase() === selectedBrand.toLowerCase()) {
                if (p.features?.includes('Mujer')) genders.add('Mujer');
                if (p.features?.includes('Hombre')) genders.add('Hombre');
                if (p.features?.includes('Unisex')) genders.add('Unisex');
            }
        });

        if (genders.size === 0) return ['Hombre', 'Mujer', 'Unisex'];

        return ['Hombre', 'Mujer', 'Unisex'].filter(g => genders.has(g));
    }, [products, selectedBrand]);

    const addToCart = (product: Product, size?: string, color?: string) => {
        const variant = product.variants?.find(v =>
            (size ? v.size === size : true) &&
            (color ? v.color === color : true)
        ) || product.variants?.[0];

        // Find the image that matches the selected color
        const colorImage = color && product.imageObjects?.find(
            img => img.color?.trim().toLowerCase() === color.trim().toLowerCase()
        )?.url;

        setCart(prev => {
            const existing = prev.find(item =>
                item.id === product.id &&
                item.selectedSize === size &&
                item.selectedColor === color
            );

            if (existing) {
                return prev.map(item =>
                    (item.id === product.id && item.selectedSize === size && item.selectedColor === color)
                        ? { ...item, quantity: item.quantity + 1 }
                        : item
                );
            }

            const creditPrice = (product.originalPrice > product.price) ? product.originalPrice : product.price;

            return [...prev, {
                ...product,
                price: creditPrice,
                image: colorImage || product.image, // Use color-specific image if found
                quantity: 1,
                selectedSize: size || variant?.size,
                selectedColor: color || variant?.color,
                selectedColorCode: variant?.color_code,
                variantId: variant?.id
            }];
        });
        setIsCartOpen(true);
    };

    const removeFromCart = (id: string, size?: string, color?: string) => {
        setCart(prev => prev.filter(item =>
            !(item.id === id && item.selectedSize === size && item.selectedColor === color)
        ));
    };

    const updateQuantity = (id: string, delta: number, size?: string, color?: string) => {
        setCart(prev => prev.map(item => {
            if (item.id === id && item.selectedSize === size && item.selectedColor === color) {
                const newQty = Math.max(1, item.quantity + delta);
                return { ...item, quantity: newQty };
            }
            return item;
        }));
    };

    const handleFooterSubscribe = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!footerEmail || footerSubStatus !== 'idle') return;
        setFooterSubStatus('loading');
        // Guardamos día/mes de cumpleaños con un año neutro (no preguntamos el año).
        const birthdayISO = footerBirthDay && footerBirthMonth
            ? `2000-${footerBirthMonth.padStart(2, '0')}-${footerBirthDay.padStart(2, '0')}`
            : null;
        try {
            await supabase.from('newsletter_subscribers').insert({ email: footerEmail, birthday: birthdayISO });
            await supabase.functions.invoke('send-welcome-email', {
                body: { email: footerEmail }
            });
        } catch (_) { /* Si falla o no existe tabla, igual mostramos éxito visualmente */ }
        localStorage.setItem('shams_newsletter_v8', 'true');
        setFooterSubStatus('success');
    };

    const decrementLocalStock = (purchasedItems: any[]) => {
        setProducts(prev => prev.map(p => {
            const bought = purchasedItems.find(i => i.productId === p.id);
            if (!bought) return p;
            return {
                ...p,
                variants: p.variants?.map((v: any) =>
                    v.id === bought.variantId
                        ? { ...v, stock: Math.max(0, (v.stock || 0) - bought.quantity) }
                        : v
                )
            };
        }));
    };

    const handleCheckoutConfirm = async (formData: any) => {
        try {
            const orderItems = cart.map(item => ({
                productId: item.id,
                variantId: item.variantId,
                name: item.name,
                brand: item.brand,
                image: item.image,
                price: item.price,
                quantity: item.quantity,
                size: item.selectedSize || 'U',
                color: item.selectedColor || ''
            }));

            const order = await createOrder(formData, orderItems);

            // Si es envío a domicilio, crear el envío en Correo Argentino (sin bloquear el flujo)
            if (formData.shippingMethod === 'envio') {
                const functionsUrl = import.meta.env.VITE_SUPABASE_FUNCTIONS_URL;
                fetch(`${functionsUrl}/correo-import`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        order_id: order.id,
                        order_number: order.order_number,
                        customer: {
                            firstName: formData.firstName,
                            lastName: formData.lastName,
                            email: formData.email,
                            phone: formData.phone,
                            dni: formData.dni,
                        },
                        shipping: {
                            address: formData.address,
                            addressNumber: formData.addressNumber,
                            floor: formData.floor,
                            apartment: formData.apartment,
                            city: formData.city,
                            province: formData.province,
                            postalCode: formData.postalCode,
                        },
                        items: orderItems.map(i => ({ price: i.price, quantity: i.quantity })),
                    }),
                }).catch(e => console.warn('correo-import error (no crítico):', e));
            }

            const itemsText = orderItems
                .map(i => `• ${i.name} (T: ${i.size}) x${i.quantity} — $${i.price.toLocaleString('es-AR')}`)
                .join('\n');

            const shippingLine = order.shipping_method === 'retiro'
                ? ''
                : ((order.shipping_cost || 0) === 0
                    ? 'Envío: *GRATIS* ✅'
                    : `Envío: *$${(order.shipping_cost || 0).toLocaleString('es-AR')}*`);

            if (formData.paymentMethod === 'nave') {
                // Pago con Nave (Naranja X / Banco Galicia)
                const functionsUrl = import.meta.env.VITE_SUPABASE_FUNCTIONS_URL;
                const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
                const res = await fetch(`${functionsUrl}/create-nave-preference`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': supabaseAnonKey,
                        'Authorization': `Bearer ${supabaseAnonKey}`,
                    },
                    body: JSON.stringify({
                        order_id: order.id,
                        order_number: order.order_number,
                        customer: {
                            firstName: formData.firstName,
                            lastName: formData.lastName,
                            email: formData.email,
                            phone: formData.phone,
                            dni: formData.dni,
                        },
                        total: order.total,
                        items: orderItems,
                    }),
                });

                let naveData: any = {};
                try { naveData = await res.json(); } catch { throw new Error(`Error HTTP ${res.status}: respuesta inválida del servidor`); }
                if (!naveData.checkout_url) {
                    throw new Error(naveData.error || `Error Nave ${res.status}`);
                }

                decrementLocalStock(orderItems);
                setCart([]);
                setIsCheckoutOpen(false);
                localStorage.removeItem('shams_products_v20');
                window.location.href = naveData.checkout_url;

            } else if (formData.paymentMethod === 'mercadopago' || formData.paymentMethod === 'mercadopago_saldo') {
                // Crear preferencia de Mercado Pago y redirigir
                const functionsUrl = import.meta.env.VITE_SUPABASE_FUNCTIONS_URL;

                const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
                const res = await fetch(`${functionsUrl}/create-mp-preference`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': supabaseAnonKey,
                        'Authorization': `Bearer ${supabaseAnonKey}`,
                    },
                    body: JSON.stringify({
                        order_id: order.id,
                        order_number: order.order_number,
                        customer: {
                            firstName: formData.firstName,
                            lastName: formData.lastName,
                            email: formData.email,
                            phone: formData.phone,
                            dni: formData.dni,
                        },
                        total: order.total,
                        items: orderItems,
                    }),
                });

                let mpData: any = {};
                try {
                    mpData = await res.json();
                } catch {
                    throw new Error(`Error HTTP ${res.status}: respuesta inválida del servidor`);
                }
                console.error('MP response:', res.status, mpData);
                if (!mpData.init_point) {
                    const detail = mpData.detail ? JSON.stringify(mpData.detail) : '';
                    throw new Error(mpData.error || `Error MP ${res.status}${detail ? ': ' + detail : ''}`);
                }

                decrementLocalStock(orderItems);
                setCart([]);
                setIsCheckoutOpen(false);
                localStorage.removeItem('shams_products_v20');
                window.location.href = mpData.init_point;
            } else if (formData.paymentMethod === 'transferencia') {
                const transferDiscount = settings.transfer_discount || 15;
                const bankHolder = settings.bank_holder || 'YOLANDA TERUZ';
                const bankCbu = settings.bank_cbu || '0070233320000006212542';
                const bankAlias = settings.bank_alias || '';
                const bankName = settings.bank_name || 'Banco Galicia';

                const whatsappNumber = settings.whatsapp_number || '5493412175258';

                const deliveryInfo = formData.shippingMethod === 'retiro'
                    ? `📍 Retiro en local`
                    : `📬 Envío a: ${formData.address} ${formData.addressNumber}${formData.apartment ? ` ${formData.apartment}` : ''}, ${formData.city}, ${formData.province} (CP: ${formData.postalCode})`;

                const msg = [
                    `🏦 *NUEVO PEDIDO #${order.order_number} — TRANSFERENCIA*`,
                    `━━━━━━━━━━━━━━━━━━━━━━`,
                    ``,
                    `👤 *Cliente:* ${formData.firstName} ${formData.lastName}`,
                    `📧 *Email:* ${formData.email}`,
                    `📱 *Teléfono:* ${formData.phone || '-'}`,
                    `🪪 *DNI:* ${formData.dni || '-'}`,
                    ``,
                    `*📦 PRODUCTOS:*`,
                    itemsText,
                    ``,
                    `──────────────────────`,
                    `Subtotal: $${order.subtotal.toLocaleString('es-AR')}`,
                    ...(order.discount > 0 ? [`Descuento 15% transf.: -$${order.discount.toLocaleString('es-AR')}`] : []),
                    ...(shippingLine ? [shippingLine] : []),
                    ``,
                    `💰 *TOTAL A ABONAR: $${order.total.toLocaleString('es-AR')}*`,
                    ``,
                    `──────────────────────`,
                    `*📋 DATOS PARA LA TRANSFERENCIA:*`,
                    `🏦 Banco: ${bankName}`,
                    `👤 Titular: ${bankHolder}`,
                    `🔢 CBU: ${bankCbu}`,
                    ...(bankAlias ? [`📲 Alias: ${bankAlias}`] : []),
                    ``,
                    `──────────────────────`,
                    deliveryInfo,
                    ``,
                    `⚠️ *Por favor, primero confirmame si mi talle está en stock. Una vez que confirmes, hago la transferencia y te mando el comprobante por este chat. ¡Gracias!*`,
                ].join('\n');

                setSuccessOrderData({
                    order,
                    bankDetails: {
                        holder: bankHolder,
                        cbu: bankCbu,
                        alias: bankAlias,
                        bank: bankName
                    },
                    whatsappNumber,
                    whatsappMsg: msg
                });

                // Intento de redirección automática (algunos navegadores pueden bloquearlo, para eso está el modal de respaldo)
                setTimeout(() => {
                    const waUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`;
                    window.open(waUrl, '_blank');
                }, 100);

                decrementLocalStock(orderItems);
                setCart([]);
                setIsCheckoutOpen(false);

            } else {
                // Efectivo
                const whatsappNumber = settings.whatsapp_number || '5493412175258';
                const msg = [
                    `💵 *REGISTRO DE PEDIDO #${order.order_number} (EFECTIVO)*`,
                    ``,
                    `¡Hola! Hemos registrado tu pedido en *Multibrand* para abono en efectivo.`,
                    ``,
                    `*📦 Detalle del pedido:*`,
                    itemsText,
                    ``,
                    `Subtotal: $${order.subtotal.toLocaleString('es-AR')}`,
                    ...(shippingLine ? [shippingLine] : []),
                    `*💰 TOTAL A ABONAR: $${order.total.toLocaleString('es-AR')}*`,
                    ``,
                    `Nos pondremos en contacto contigo para coordinar el pago y el ${order.shipping_method === 'retiro' ? 'retiro' : 'envío'}. ¡Gracias!`,
                ].join('\n');

                setSuccessOrderData({
                    order,
                    bankDetails: {
                        holder: '',
                        cbu: '',
                        alias: '',
                        bank: ''
                    },
                    whatsappNumber,
                    whatsappMsg: msg
                });

                // Intento de redirección automática
                setTimeout(() => {
                    const waUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`;
                    window.open(waUrl, '_blank');
                }, 100);

                decrementLocalStock(orderItems);
                setCart([]);
                setIsCheckoutOpen(false);
            }
        } catch (error) {
            console.error(error);
            throw error;
        }
    };

    // Mejores descuentos por marca (solo para la sección de inicio)
    const brandDiscounts = useMemo(() => {
        // Usar datos de consulta rápida si ya están disponibles (completos)
        if (quickDiscountBrands.length > 0) return quickDiscountBrands.filter((brand: any) => activeBrandNames.has(brand.brand?.trim().toLowerCase()));
        // Fallback: calcular desde productos ya cargados
        const map = new Map<string, { brand: string; bestDiscount: number; image: string; count: number }>();
        products.forEach(p => {
            const brandName = p.brand?.trim();
            if (!brandName || !activeBrandNames.has(brandName.toLowerCase()) || p.is_published === false || p.is_active === false) return;
            if (!p.originalPrice || p.originalPrice <= p.price) return;
            const hasValidImage = p.image && !p.image.includes('placeholder') && !p.image.includes('No+Image');
            if (!hasValidImage) return;
            const discountPct = Math.round((p.originalPrice - p.price) / p.originalPrice * 100);
            if (discountPct < 5) return;
            const existing = map.get(brandName);
            if (!existing) {
                map.set(brandName, { brand: brandName, bestDiscount: discountPct, image: p.image, count: 1 });
            } else {
                map.set(brandName, {
                    brand: brandName,
                    bestDiscount: Math.max(existing.bestDiscount, discountPct),
                    image: discountPct > existing.bestDiscount ? p.image : existing.image,
                    count: existing.count + 1
                });
            }
        });
        return Array.from(map.values())
            .filter(b => b.count >= 1)
            .sort((a, b) => b.bestDiscount - a.bestDiscount)
            .slice(0, 12);
    }, [products, quickDiscountBrands, activeBrandNames]);

    const popularProducts = useMemo(() => {
        return products
            .filter((p: any) => {
                if (!p.is_featured) return false;
                if (p.is_published === false || p.is_active === false) return false;
                const totalStock = (p.variants || []).reduce((sum: number, v: any) => sum + (v.stock || 0), 0);
                if (!p.variants || p.variants.length === 0 || totalStock === 0) return false;
                return true;
            })
            .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0));
    }, [products]);

    // Una tarjeta por prenda (los demás colores se ven al abrirla).
    const filteredProducts = useMemo(() => collapseColorSiblings(products.filter(p => {
        // Si hay una búsqueda por nombre activa, ignoramos categoría/marca/género:
        // se busca en toda la tienda, no solo dentro de la sección actual.
        const isSearching = searchQuery.trim() !== '';

        // Filter: Solo productos publicados y activos
        if (p.is_published === false || p.is_active === false) return false;

        // Filter: Ocultar productos de prueba o test
        const testKeywords = ['prueba', 'test', 'demo', 'asdf', 'qwer', 'aaaa', 'zxcv'];
        const isTestProduct = testKeywords.some(kw => p.name?.toLowerCase().includes(kw));
        const isDummyPrice = (p.price || 0) < 50; // Productos con precio simbólico
        if (isTestProduct || isDummyPrice) return false;



        // Filter: Ocultar productos sin stock o sin variantes cargadas
        if (!p.variants || p.variants.length === 0) return false;
        const totalStock = p.variants.reduce((sum: number, v: any) => sum + (v.stock || 0), 0);
        if (totalStock === 0) return false;

        // Filter: Solo productos con foto (opcional si queremos que siempre se vea algo)
        const hasValidImage = p.image &&
            !p.image.includes('placeholder') &&
            !p.image.includes('No+Image') &&
            p.image !== 'https://via.placeholder.com/400x500?text=No+Image';

        // Categoría Cafetería check
        const CAFETERIA_BRANDS = ['bialetti'];
        const isCafeteriaProduct = p.category?.toLowerCase() === 'cafeteria' ||
            p.category?.toLowerCase() === 'cafetería' ||
            CAFETERIA_BRANDS.includes((p.brand || '').toLowerCase());
        const isCafeteriaFilterActive = selectedCategory?.toLowerCase() === 'cafeteria';

        const _catLower = (p.category || '').toLowerCase().trim();
        const isAccessoryProduct = ['accesorio', 'calzado', 'bolso', 'cartera', 'gorro', 'mochila', 'sombrero', 'gorra'].some(kw => _catLower.includes(kw));
        const isAccesoriosFilterActive = selectedCategory?.toLowerCase().includes('accesorio');

        // Filter by Category
        const matchesCategory = !selectedCategory || selectedCategory === 'Todos' ||
            p.category?.toLowerCase() === selectedCategory.toLowerCase() ||
            (isCafeteriaFilterActive && CAFETERIA_BRANDS.includes((p.brand || '').toLowerCase())) ||
            (isAccesoriosFilterActive && isAccessoryProduct);

        // Excluir categorías de la lista negra global SOLO si no hay un filtro de marca o categoría activo
        if (!isSearching && !selectedCategory && !selectedBrand && isCafeteriaProduct) {
            return false;
        }

        // Excluir accesorios de vistas por género — solo aparecen al filtrar por ACCESORIOS
        if (!isSearching && selectedGender && !selectedCategory && isAccessoryProduct) {
            return false;
        }

        // Filter by Brand
        const matchesBrand = !selectedBrand ||
            p.brand?.toLowerCase() === selectedBrand.toLowerCase();

        // Filter by Gender
        const productGenders = (p.features || []).map((f: string) => f?.toLowerCase());
        const isUnisex = productGenders.includes('unisex');
        const matchesGender = !selectedGender || isCafeteriaFilterActive || (() => {
            if (isCafeteriaProduct) return false;
            const g = selectedGender.toLowerCase();
            // Unisex aparece en Hombre, Mujer y Unisex
            if (isUnisex && (g === 'hombre' || g === 'mujer' || g === 'unisex')) return true;
            // Coincidencia directa con el género seleccionado
            return productGenders.includes(g);
        })() || (p.brand?.toLowerCase() === 'cibeles' && selectedGender === 'Mujer');

        // Filter by Search Query
        const searchTerms = searchQuery.toLowerCase().trim().split(/\s+/);
        const matchesSearch = searchQuery.trim() === '' || searchTerms.every(term =>
            p.name.toLowerCase().includes(term) ||
            (p.brand && p.brand.toLowerCase().includes(term)) ||
            (p.category && p.category.toLowerCase().includes(term))
        );

        // Filter by Size
        const matchesSize = !selectedSize || p.variants?.some(v => v.size.toUpperCase().trim() === selectedSize && v.stock > 0);

        // Si tenemos fotos, filtramos por fotos. Si NO hay productos con fotos, dejamos pasar los sin foto para que el usuario vea la data.
        const totalWithPhotos = products.filter(prod => prod.image && !prod.image.includes('placeholder')).length;
        const finalImageCheck = (totalWithPhotos > 0) ? hasValidImage : true;

        const matchesScope = isSearching || (matchesCategory && matchesBrand && matchesGender);
        if (!(finalImageCheck && matchesScope && matchesSearch && matchesSize)) return false;

        return true;
    }).sort((a, b) => {
        // Sin orden elegido: orden por defecto de la tienda (ingresos recientes
        // primero). Se aplica acá porque el catálogo llega por partes y desde la
        // caché del navegador, sin un orden global garantizado.
        if (!selectedOrder) return compareStoreProducts(a, b);

        const discountA = a.originalPrice > 0 ? (a.originalPrice - a.price) / a.originalPrice : 0;
        const discountB = b.originalPrice > 0 ? (b.originalPrice - b.price) / b.originalPrice : 0;

        if (selectedOrder === 'descuento-mayor') {
            return discountB - discountA;
        } else if (selectedOrder === 'descuento-menor') {
            return discountA - discountB;
        }
        
        // Orden por defecto if no extra order is chosen
        const sortA = a.sort_order || 99999;
        const sortB = b.sort_order || 99999;
        if (sortA !== sortB) {
            return sortA - sortB;
        }
        return (a.name || '').localeCompare(b.name || '');
    }), products), [products, selectedCategory, selectedBrand, selectedGender, searchQuery, selectedSize, selectedOrder]);

    // Note: The full-screen loading blocker was removed here to allow instant FCP.

    if (error) {
        return (
            <div className="min-h-screen bg-[var(--color-background)] flex items-center justify-center p-6 text-center">
                <div className="max-w-md">
                    <X className="text-red-500 mx-auto mb-6" size={48} />
                    <h2 className="text-2xl font-black uppercase tracking-widest mb-4">Interferencia de Red</h2>
                    <p className="text-zinc-500 mb-8 uppercase text-[10px] tracking-widest leading-loose">
                        La conexión fue interrumpida (AbortError). Esto suele ocurrir si un antivirus, firewall o extensión está bloqueando la base de datos. <br /><br />
                        Intenta: <br />
                        1. Refrescar con Ctrl + F5<br />
                        2. Usar una ventana Incógnito<br />
                        3. Desactivar extensiones de bloqueo
                    </p>
                    <button
                        onClick={() => window.location.reload()}
                        className="bg-white text-black px-8 py-3 rounded-none font-black uppercase tracking-widest text-xs hover:bg-[#e0e0e0] transition-all"
                    >
                        Reintentar
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen relative selection:bg-black selection:text-white bg-[var(--color-background)] text-[var(--color-text)]">
            <Navbar
                cartCount={cart.reduce((s, i) => s + i.quantity, 0)}
                onOpenCart={() => setIsCartOpen(true)}
                favoritesCount={favorites.length}
                onOpenFavorites={() => setIsFavoritesOpen(true)}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                categoriesByGender={categoriesByGender}
                brands={brands}
                onOpenAuth={() => setIsAuthOpen(true)}
                customerName={customer?.name}
                products={products}
                onSelectProduct={openProduct}
            />

            <main style={{ paddingTop: 'var(--navbar-height, 220px)' }}>
                {(loading || (skuParam && !selectedProduct && isProductDeepLinkLoading)) && !selectedProduct ? (
                    <div className="flex flex-col items-center justify-center py-20 min-h-[50vh]">
                        <Loader className="animate-spin text-black mb-4" size={48} />
                        <span className="text-[10px] font-black tracking-[0.5em] text-[#999] uppercase animate-pulse">
                            {isProductDeepLinkLoading ? "Buscando artículo..." : "Sincronizando Inventario..."}
                        </span>
                    </div>
                ) : (
                    <>
                        {/* Las secciones de la home quedan montadas detrás de la ficha de producto:
                            si se ocultaran al abrirla, la página se achica y se pierde el lugar. */}
                        {!selectedBrand && !selectedGender && !selectedCategory && (
                            <>
                                <Hero />

                                {/* Sección Editorial: Nuestros Elegidos (curaduría manual vía "Últimos Ingresos" en el admin) */}
                                {popularProducts.length > 0 && (
                                    <section className="py-10">
                                        <h2 className="text-center uppercase tracking-[0.3em] text-sm md:text-base font-bold text-[var(--color-text)] mb-6 px-4">
                                            NUESTROS ELEGIDOS
                                        </h2>
                                        <div className="relative px-4 md:px-12">
                                            {picksScrollPos > 20 && (
                                                <button
                                                    onClick={() => { pausePicksAutoScroll(); picksScrollRef.current?.scrollBy({ left: -420, behavior: 'smooth' }); }}
                                                    className="hidden md:flex absolute left-1 top-[38%] -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                                >
                                                    <ChevronLeft size={22} strokeWidth={2.5} />
                                                </button>
                                            )}
                                            <button
                                                onClick={() => { pausePicksAutoScroll(); picksScrollRef.current?.scrollBy({ left: 420, behavior: 'smooth' }); }}
                                                className="hidden md:flex absolute right-1 top-[38%] -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                            >
                                                <ChevronRight size={22} strokeWidth={2.5} />
                                            </button>
                                            <div
                                                ref={setPicksScrollNode}
                                                onScroll={(e) => setPicksScrollPos((e.target as HTMLDivElement).scrollLeft)}
                                                className="flex gap-3 md:gap-5 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']"
                                            >
                                                {popularProducts.map((product: any) => {
                                                    const secondImage = (product.images || []).find((url: string) => url && url !== product.image);
                                                    return (
                                                    <div
                                                        key={product.id}
                                                        onClick={() => setSelectedProduct(product)}
                                                        className="relative shrink-0 group cursor-pointer flex flex-col"
                                                        style={{ width: '26vw', minWidth: '260px' }}
                                                    >
                                                        <div className="aspect-[3/4] relative overflow-hidden">
                                                            <img
                                                                src={product.image}
                                                                alt={product.name}
                                                                className={`w-full h-full object-cover transition-opacity duration-500 ${secondImage ? 'group-hover:opacity-0' : 'group-hover:scale-105 transition-transform'}`}
                                                                loading="lazy"
                                                            />
                                                            {secondImage && (
                                                                <img
                                                                    src={secondImage}
                                                                    alt={product.name}
                                                                    className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                                                                    loading="lazy"
                                                                />
                                                            )}
                                                            <div className="absolute top-3 left-3 flex flex-col gap-2">
                                                                <ProductBadges product={product} />
                                                            </div>
                                                        </div>
                                                        <div className="pt-3 px-1 flex flex-col gap-1">
                                                            <p className="text-[var(--color-text)] text-[11px] md:text-sm font-semibold uppercase tracking-wide truncate">
                                                                {product.name}
                                                            </p>
                                                            <span className="text-[var(--color-text)] text-[13px] md:text-base font-black tracking-tighter">
                                                                ${product.price.toLocaleString()}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </section>
                                )}

                                {/* Marquee de marcas oculto a pedido (2026-09-21) - dejar código para reactivar más adelante */}
                                {false && (
                                    <div id="brands">
                                        <BrandMarquee />
                                    </div>
                                )}
                        {/* Sección "Modelos más pedidos esta semana" oculta a pedido (2026-08-18) - dejar código para reactivar más adelante */}
                        {false && brandDiscounts.length > 0 && (
                            <section className="py-10 px-4 md:px-12 max-w-screen-2xl mx-auto">
                                <div className="mb-6 px-1">
                                    <span className="text-[#999] uppercase tracking-[0.4em] text-[10px] block mb-2 font-bold">DESCUENTOS ACTIVOS</span>
                                    <h2 className="font-heading text-2xl md:text-4xl font-bold tracking-tighter text-[var(--color-text)]">
                                        MODELOS MÁS PEDIDOS <span className="text-[var(--color-text)] italic">ESTA SEMANA</span>
                                    </h2>
                                </div>
                                <div className="relative">
                                    {/* Gradiente izquierda — sutil */}
                                    {brandsScrollPos > 20 && (
                                        <div className="absolute left-0 top-0 bottom-4 w-10 bg-gradient-to-r from-white/70 to-transparent z-10 pointer-events-none" />
                                    )}
                                    {/* Gradiente derecha — sutil */}
                                    <div className="absolute right-0 top-0 bottom-4 w-10 bg-gradient-to-l from-white/70 to-transparent z-10 pointer-events-none" />
                                    {/* Flecha izquierda */}
                                    {brandsScrollPos > 20 && (
                                        <button
                                            onClick={() => { brandsScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' }); }}
                                            className="absolute left-1 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 flex items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                        >
                                            <ChevronLeft size={22} strokeWidth={2.5} />
                                        </button>
                                    )}
                                    {/* Flecha derecha */}
                                    <button
                                        onClick={() => { brandsScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' }); }}
                                        className="absolute right-1 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 flex items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                    >
                                        <ChevronRight size={22} strokeWidth={2.5} />
                                    </button>
                                    <div
                                        ref={brandsScrollRef}
                                        onScroll={(e) => setBrandsScrollPos((e.target as HTMLDivElement).scrollLeft)}
                                        className="flex gap-3 md:gap-4 overflow-x-auto pb-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']"
                                    >
                                    {brandDiscounts.map(({ brand, image }) => {
                                        const params = new URLSearchParams(searchParams);
                                        params.set('marca', brand);
                                        const displayImage = (() => { try { const m: Record<string,string> = JSON.parse(settings.brand_featured_images || '{}'); return m[brand] || image; } catch(_) { return image; } })();
                                        return (
                                            <button
                                                key={brand}
                                                onClick={() => navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true })}
                                                className="shrink-0 relative group w-36 md:w-48 rounded-none overflow-hidden border border-[var(--color-text)]/10 hover:border-black/40 transition-all duration-300 hover:scale-[1.02]"
                                            >
                                                <div className="aspect-[3/4] relative">
                                                    <img
                                                        src={displayImage}
                                                        alt={brand}
                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                        loading="lazy"
                                                    />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                                                    <div className="absolute bottom-0 left-0 right-0 p-3 text-left">
                                                        <p className="text-white font-black text-xs md:text-sm uppercase tracking-widest truncate leading-tight">{brand}</p>
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                    </div>
                                </div>
                            </section>
                        )}

                        {/* Sección Editorial: Nuestros Elegidos en Sale */}
                        {(() => {
                            // Un producto puede estar en oferta por dos vías: compareAtPrice (mecanismo nuevo)
                            // o sale_price ya aplicado dentro de "price" (mecanismo legado, ej. Hunter).
                            // Calculamos precio de lista y precio actual de forma genérica para cubrir ambas.
                            // Elegidos a mano en el editor de producto (isSalePick) — ya no es automático
                            // por descuento, es curaduría manual.
                            const papaItems = products
                                .filter((p: any) => p.isSalePick)
                                .filter((p: any) => p.image && !p.image.includes('placeholder') && !p.image.includes('No+Image'))
                                .filter((p: any) => {
                                    // Mismo criterio de "producto visible" que la grilla principal:
                                    // no mostrar en Sale lo que no se muestra en la tienda (sin stock, despublicado, etc.)
                                    if (p.is_published === false || p.is_active === false) return false;
                                    const totalStock = (p.variants || []).reduce((sum: number, v: any) => sum + (v.stock || 0), 0);
                                    if (!p.variants || p.variants.length === 0 || totalStock === 0) return false;
                                    return true;
                                })
                                .map((p: any) => {
                                    // La curaduría es manual (isSalePick) — un producto puede entrar acá
                                    // aunque no tenga descuento cargado. Solo se tacha un precio si hay un
                                    // SALE real (compareAtPrice); el precio mostrado es el mismo que cobra
                                    // el carrito (un sale_price legado ya no se muestra como precio).
                                    const hasNewSaleFlag = !!p.compareAtPrice && p.compareAtPrice > p.originalPrice;
                                    const listPrice = hasNewSaleFlag ? p.compareAtPrice : null;
                                    const currentPrice = hasNewSaleFlag
                                        ? p.originalPrice
                                        : (p.originalPrice > p.price ? p.originalPrice : p.price);
                                    return { ...p, __listPrice: listPrice, __currentPrice: currentPrice };
                                })
                                .sort((a: any, b: any) => {
                                    const discountA = a.__listPrice ? (a.__listPrice - a.__currentPrice) / a.__listPrice : 0;
                                    const discountB = b.__listPrice ? (b.__listPrice - b.__currentPrice) / b.__listPrice : 0;
                                    return discountB - discountA;
                                });
                            if (papaItems.length === 0) return null;
                            return (
                                <section className="py-10">
                                    <h2 className="text-center uppercase tracking-[0.3em] text-sm md:text-base font-bold text-[var(--color-text)] mb-6 px-4">
                                        NUESTROS ELEGIDOS EN SALE
                                    </h2>
                                    <div className="relative px-4 md:px-12">
                                        {/* Flecha izquierda (solo desktop, el celular se mueve con el dedo) */}
                                        {saleScrollPos > 20 && (
                                            <button
                                                onClick={() => { pauseSaleAutoScroll(); saleScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' }); }}
                                                className="hidden md:flex absolute left-1 top-[38%] -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                            >
                                                <ChevronLeft size={22} strokeWidth={2.5} />
                                            </button>
                                        )}
                                        {/* Flecha derecha */}
                                        <button
                                            onClick={() => { pauseSaleAutoScroll(); saleScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' }); }}
                                            className="hidden md:flex absolute right-1 top-[38%] -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-[var(--color-text)]/20 items-center justify-center text-[var(--color-text)] active:scale-95 transition-all shadow-xl"
                                        >
                                            <ChevronRight size={22} strokeWidth={2.5} />
                                        </button>
                                        <div
                                            ref={setSaleScrollNode}
                                            onScroll={(e) => setSaleScrollPos((e.target as HTMLDivElement).scrollLeft)}
                                            className="flex gap-3 md:gap-4 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']"
                                        >
                                            {papaItems.map((product: any) => {
                                                const discountPct = product.__listPrice
                                                    ? Math.round((1 - product.__currentPrice / product.__listPrice) * 100)
                                                    : null;
                                                const saleSecondImage = (product.images || []).find((url: string) => url && url !== product.image);
                                                return (
                                                    <div
                                                        key={product.id}
                                                        onClick={() => setSelectedProduct(product)}
                                                        className="relative shrink-0 group cursor-pointer flex flex-col"
                                                        style={{ width: '24vw', minWidth: '190px' }}
                                                    >
                                                        <div className="aspect-[3/4] relative overflow-hidden">
                                                            <img
                                                                src={product.image}
                                                                alt={product.name}
                                                                className={`w-full h-full object-cover transition-opacity duration-500 ${saleSecondImage ? 'group-hover:opacity-0' : 'group-hover:scale-105 transition-transform'}`}
                                                                loading="lazy"
                                                            />
                                                            {saleSecondImage && (
                                                                <img
                                                                    src={saleSecondImage}
                                                                    alt={product.name}
                                                                    className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                                                                    loading="lazy"
                                                                />
                                                            )}
                                                            <div className="absolute top-3 left-3 flex flex-col gap-2">
                                                                {discountPct !== null && (
                                                                    <span className="self-start bg-red-600 text-white text-[10px] md:text-xs font-black px-2 py-1 uppercase tracking-tighter">
                                                                        -{discountPct}%
                                                                    </span>
                                                                )}
                                                                <ProductBadges product={product} />
                                                            </div>
                                                        </div>
                                                        <div className="pt-3 px-1 flex flex-col gap-2">
                                                            <p className="text-[var(--color-text)] text-[11px] md:text-sm font-semibold uppercase tracking-wide truncate">
                                                                {product.name}
                                                            </p>
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                {product.__listPrice !== null && (
                                                                    <span className="text-[var(--color-text-muted)] text-[10px] md:text-xs line-through">
                                                                        ${product.__listPrice.toLocaleString()}
                                                                    </span>
                                                                )}
                                                                <span className="text-[var(--color-text)] text-[13px] md:text-base font-black tracking-tighter">
                                                                    ${product.__currentPrice.toLocaleString()}
                                                                </span>
                                                            </div>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); setSelectedProduct(product); }}
                                                                className="mt-1 w-full py-2.5 md:py-3 text-[10px] md:text-xs font-bold tracking-[0.2em] uppercase border border-[var(--color-text)] text-[var(--color-text)] hover:bg-[var(--color-text)] hover:text-white transition-colors"
                                                            >
                                                                Comprar
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </section>
                            );
                        })()}
                    </>
                )}

                {/* Collection Section: se muestra siempre, incluso en la home "pelada" —
                    ahí aparece como "TODA LA COLECCIÓN" debajo de "Nuestros Elegidos en Sale",
                    paginada igual que cualquier otra colección (24 a la vez + "seguir cargando"). */}
                <section
                    className={`pb-32 px-0.5 md:px-12 max-w-screen-2xl mx-auto ${(selectedBrand || selectedGender || selectedCategory) ? 'pt-6 md:pt-8' : 'pt-4'}`}
                    id="new"
                    style={{ scrollMarginTop: '200px' }}
                >
                    <div className="flex flex-col md:flex-row md:items-start justify-between mb-6 px-1.5 md:px-0 gap-6 md:gap-10">
                        <div className={`pt-0 ${selectedBrand ? 'w-full md:flex-1' : ''}`}>
                            <span className="text-[#999] uppercase tracking-[0.4em] text-[10px] block mb-2 font-bold">
                                {selectedBrand?.toUpperCase() === 'PERRAMUS' ? (
                                    <span className="flex items-center gap-2">
                                        <span className="w-8 h-[1px] bg-[#ccc]"></span>
                                        OPORTUNIDAD ÚNICA
                                        <span className="w-8 h-[1px] bg-[#ccc]"></span>
                                    </span>
                                ) : selectedBrand?.toUpperCase() === 'HUNTER' ? 'HUNTER' : (selectedBrand || isBrandFilterOpen ? 'COLECCIÓN EXCLUSIVA' : '')}
                            </span>
                            <h2 className="font-heading text-lg md:text-2xl font-bold tracking-tighter text-[var(--color-text)] leading-tight mt-6 md:mt-10">
                                {selectedBrand ? (
                                    // Banner de la marca: carrusel con las imágenes del admin
                                    // (Banners Marcas); sin imágenes, el de siempre.
                                    <BrandBannerCarousel
                                        key={selectedBrand}
                                        brand={selectedBrand}
                                        fallback={selectedBrand.toUpperCase() === 'HUNTER' ? (
                                            <div className="flex flex-col items-start leading-tight animate-in fade-in slide-in-from-left-8 duration-700 mt-2 w-full">
                                                <img
                                                    src="/banners/banner hunter.png"
                                                    alt="Hunter"
                                                    className="w-full h-auto block"
                                                />
                                            </div>
                                        ) : (
                                            <div className="flex flex-col items-start leading-tight animate-in fade-in slide-in-from-left-8 duration-700 mt-2">
                                                <span className="text-2xl md:text-4xl font-black text-[var(--color-text)] tracking-[0.1em] uppercase">
                                                    {selectedBrand}
                                                </span>
                                            </div>
                                        )}
                                    />
                                ) : selectedCategory ? (
                                    <div className="flex flex-col items-start leading-tight animate-in fade-in slide-in-from-left-8 duration-700 mt-2">
                                        <span className="text-2xl md:text-4xl font-black text-[var(--color-text)] tracking-[0.1em] uppercase">
                                            {selectedCategory.toLowerCase() === 'cafeteria' ? 'SPECIALITY COFFEE' : selectedCategory}
                                        </span>
                                    </div>
                                ) : selectedGender ? (
                                    <div className="flex flex-col items-start leading-tight animate-in fade-in slide-in-from-left-8 duration-700 mt-2">
                                        <span className="text-2xl md:text-4xl font-black text-[var(--color-text)] tracking-[0.1em] uppercase">
                                            {selectedGender}
                                        </span>
                                    </div>
                                ) : (
                                    <>TODA LA <span className="text-[var(--color-text)] italic">COLECCIÓN</span></>
                                )}
                            </h2>
                        </div>
                    </div>

                    {/* Barra de Filtros Sticky y Compacta - Diseño Premium */}
                    <div className="sticky z-[90] w-full bg-white backdrop-blur-md py-4 px-3 md:px-6 mb-6 md:mb-8 border-y border-[var(--color-text)]/5 shadow-[0_15px_35px_rgba(0,0,0,0.04)]" style={{ top: 'var(--navbar-height, 130px)' }}>
                        <div className="flex flex-col gap-2 md:gap-3">
                            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 md:gap-4">
                                <p className="text-[10px] md:text-xs font-black tracking-[0.2em] uppercase text-[var(--color-text)]/50 shrink-0">
                                    Refiná tu búsqueda
                                </p>
                                <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar w-full xl:w-auto relative [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']">
                                    <button
                                        onClick={() => { setIsBrandFilterOpen(!isBrandFilterOpen); setIsCategoryFilterOpen(false); setIsSizeFilterOpen(false); setIsGenderFilterOpen(false); setIsOrderFilterOpen(false); }}
                                        className={`flex items-center gap-1.5 px-3 py-2 md:px-5 md:py-2.5 rounded-none border transition-all text-[10px] md:text-xs font-black tracking-[0.1em] md:tracking-[0.15em] uppercase whitespace-nowrap shrink-0 active:scale-95 ${isBrandFilterOpen || selectedBrand
                                            ? 'bg-black text-white border-black shadow-[0_5px_15px_rgba(0,0,0,0.2)]'
                                            : 'border-black/10 text-black/60 hover:border-black/30 hover:bg-black/5'
                                            }`}
                                    >
                                        <Tag size={10} className={isBrandFilterOpen || selectedBrand ? 'text-white' : ''} />
                                        <span>{selectedBrand || 'MARCA'}</span>
                                    </button>

                                    <button
                                        onClick={() => { setIsCategoryFilterOpen(!isCategoryFilterOpen); setIsBrandFilterOpen(false); setIsSizeFilterOpen(false); setIsGenderFilterOpen(false); setIsOrderFilterOpen(false); }}
                                        className={`flex items-center gap-1.5 px-3 py-2 md:px-5 md:py-2.5 rounded-none border transition-all text-[10px] md:text-xs font-black tracking-[0.1em] md:tracking-[0.15em] uppercase whitespace-nowrap shrink-0 active:scale-95 ${isCategoryFilterOpen || selectedCategory
                                            ? 'bg-black text-white border-black shadow-[0_5px_15px_rgba(0,0,0,0.2)]'
                                            : 'border-black/10 text-black/60 hover:border-black/30 hover:bg-black/5'
                                            }`}
                                    >
                                        <Filter size={10} className={isCategoryFilterOpen || selectedCategory ? 'text-white' : ''} />
                                        <span>{selectedCategory || 'CATEGORÍA'}</span>
                                    </button>

                                    <button
                                        onClick={() => { setIsGenderFilterOpen(!isGenderFilterOpen); setIsBrandFilterOpen(false); setIsCategoryFilterOpen(false); setIsSizeFilterOpen(false); setIsOrderFilterOpen(false); }}
                                        className={`flex items-center gap-1.5 px-3 py-2 md:px-5 md:py-2.5 rounded-none border transition-all text-[10px] md:text-xs font-black tracking-[0.1em] md:tracking-[0.15em] uppercase whitespace-nowrap shrink-0 active:scale-95 ${isGenderFilterOpen || selectedGender
                                            ? 'bg-black text-white border-black shadow-[0_5px_15px_rgba(0,0,0,0.2)]'
                                            : 'border-black/10 text-black/60 hover:border-black/30 hover:bg-black/5'
                                            }`}
                                    >
                                        <Users size={10} className={isGenderFilterOpen || selectedGender ? 'text-white' : ''} />
                                        <span>{selectedGender || 'GÉNERO'}</span>
                                    </button>

                                    <button
                                        onClick={() => { setIsSizeFilterOpen(!isSizeFilterOpen); setIsBrandFilterOpen(false); setIsCategoryFilterOpen(false); setIsGenderFilterOpen(false); setIsOrderFilterOpen(false); }}
                                        className={`flex items-center gap-1.5 px-3 py-2 md:px-5 md:py-2.5 rounded-none border transition-all text-[10px] md:text-xs font-black tracking-[0.1em] md:tracking-[0.15em] uppercase whitespace-nowrap shrink-0 active:scale-95 ${isSizeFilterOpen || selectedSize
                                            ? 'bg-black text-white border-black shadow-[0_5px_15px_rgba(0,0,0,0.2)]'
                                            : 'border-black/10 text-black/60 hover:border-black/30 hover:bg-black/5'
                                            }`}
                                    >
                                        <Ruler size={10} className={isSizeFilterOpen || selectedSize ? 'text-white' : ''} />
                                        <span>{selectedSize ? `TALLE: ${selectedSize}` : 'TALLE'}</span>
                                    </button>


                                    <button
                                        onClick={() => { setIsOrderFilterOpen(!isOrderFilterOpen); setIsBrandFilterOpen(false); setIsCategoryFilterOpen(false); setIsGenderFilterOpen(false); setIsSizeFilterOpen(false); }}
                                        className={`flex items-center gap-1.5 px-3 py-2 md:px-5 md:py-2.5 rounded-none border transition-all text-[10px] md:text-xs font-black tracking-[0.1em] md:tracking-[0.15em] uppercase whitespace-nowrap shrink-0 active:scale-95 ${isOrderFilterOpen || selectedOrder
                                            ? 'bg-black text-white border-black shadow-[0_5px_15px_rgba(0,0,0,0.2)]'
                                            : 'border-black/10 text-black/60 hover:border-black/30 hover:bg-black/5'
                                            }`}
                                    >
                                        <Tag size={10} className={isOrderFilterOpen || selectedOrder ? 'text-white' : ''} />
                                        <span>{selectedOrder === 'descuento-mayor' ? '% MAYOR OFF' : selectedOrder === 'descuento-menor' ? '% MENOR OFF' : 'ORDENAR'}</span>
                                    </button>

                                    {(selectedBrand || selectedSize || selectedCategory || searchQuery || selectedOrder) && (
                                        <button
                                            onClick={() => {
                                                const params = new URLSearchParams(searchParams);
                                                params.delete('categoria');
                                                params.delete('marca');
                                                params.delete('orden');
                                                params.delete('search');
                                                navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                setSelectedSize(null);
                                                setSearchQuery('');
                                                setIsBrandFilterOpen(false);
                                                setIsSizeFilterOpen(false);
                                                setIsCategoryFilterOpen(false);
                                                setIsGenderFilterOpen(false);
                                                setIsOrderFilterOpen(false);
                                            }}
                                            className="group flex items-center gap-1.5 px-3 py-1.5 md:px-5 md:py-2.5 rounded-none border border-black text-black text-[9px] md:text-sm font-black tracking-[0.1em] md:tracking-[0.2em] uppercase transition-all invert-hover-btn whitespace-nowrap shrink-0"
                                        >
                                            <Trash2 size={12} className="group-hover:rotate-12 transition-transform" />
                                            <span>BORRAR</span>
                                        </button>
                                    )}
                                </div>

                                {/* Expandable Gender Filter Panel */}
                                {isGenderFilterOpen && (
                                    <div className="absolute top-[110%] left-0 right-0 p-6 bg-white border border-black/5 rounded-none w-full xl:w-[550px] z-[50] shadow-[0_30px_100px_rgba(0,0,0,0.12)] animate-in fade-in slide-in-from-top-4 duration-500 xl:left-auto xl:right-0">
                                        <div className="flex justify-between items-center mb-6">
                                            <h4 className="text-[10px] font-black tracking-[0.3em] text-[#999] uppercase">SELECCIONAR GÉNERO</h4>
                                            {selectedGender && (
                                                <button
                                                    onClick={() => {
                                                        const params = new URLSearchParams(searchParams);
                                                        params.delete('genero');
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsGenderFilterOpen(false);
                                                    }}
                                                    className="flex items-center gap-2 px-4 py-2 rounded-none bg-red-500/10 text-red-500 text-[9px] font-black tracking-widest hover:bg-red-500 hover:text-white transition-all border border-red-500/20 uppercase"
                                                >
                                                    <X size={12} /> QUITAR FILTRO
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
                                            {['Mujer', 'Hombre', 'Unisex'].map(gender => (
                                                <button
                                                    key={gender}
                                                    onClick={() => {
                                                        const newGender = selectedGender === gender ? '' : gender;
                                                        const params = new URLSearchParams(searchParams);
                                                        if (newGender) params.set('genero', newGender);
                                                        else params.delete('genero');
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsGenderFilterOpen(false);
                                                    }}
                                                    className={`w-full text-left px-4 py-3 rounded-none border transition-all text-[11px] font-black tracking-[0.2em] uppercase ${selectedGender === gender
                                                        ? 'bg-black text-white border-black'
                                                        : 'border-[var(--color-text)]/5 text-[var(--color-text)] hover:bg-black/5 hover:border-[var(--color-text)]/20 hover:pl-6'
                                                        }`}
                                                >
                                                    {gender}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Expandable Brand Filter Panel */}
                                {isBrandFilterOpen && (
                                    <div className="absolute top-[110%] left-0 right-0 p-6 bg-white border border-black/5 rounded-none w-full xl:w-[550px] z-[50] shadow-[0_30px_100px_rgba(0,0,0,0.12)] animate-in fade-in slide-in-from-top-4 duration-500 xl:left-auto xl:right-0">
                                        <div className="flex justify-between items-center mb-6">
                                            <h4 className="text-[10px] font-black tracking-[0.3em] text-[#999] uppercase">SELECCIONAR MARCA</h4>
                                            {selectedBrand && (
                                                <button
                                                    onClick={() => {
                                                        const params = new URLSearchParams(searchParams);
                                                        params.delete('marca');
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsBrandFilterOpen(false);
                                                    }}
                                                    className="flex items-center gap-2 px-4 py-2 rounded-none bg-red-500/10 text-red-500 text-[9px] font-black tracking-widest hover:bg-red-500 hover:text-white transition-all border border-red-500/20 uppercase"
                                                >
                                                    <X size={12} /> QUITAR FILTRO
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
                                            {brands
                                                .filter(brand => {
                                                    if (selectedGender && selectedGender.toUpperCase() === 'HOMBRE') {
                                                        const allowed = ['PERRAMUS', 'NAUTICA', 'HUNTER'];
                                                        return allowed.includes(brand.name.toUpperCase());
                                                    }
                                                    return true;
                                                })
                                                .map(brand => (
                                                    <button
                                                        key={brand.id}
                                                        onClick={() => {
                                                            const newBrand = selectedBrand === brand.name ? '' : brand.name;
                                                            const params = new URLSearchParams(searchParams);
                                                            if (newBrand) params.set('marca', newBrand);
                                                            else params.delete('marca');
                                                            navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                            setIsBrandFilterOpen(false);
                                                        }}
                                                        className={`w-full px-4 py-3 flex items-center justify-between rounded-none text-left border transition-all uppercase group ${selectedBrand === brand.name
                                                            ? 'bg-black text-white border-black'
                                                            : 'bg-black/5 text-[var(--color-text)] border-[var(--color-text)]/10 hover:border-black/30 hover:bg-black/10'
                                                            }`}
                                                        title={brand.name}
                                                    >
                                                        <div className="flex items-center gap-4">
                                                            {brand.logo_url && (
                                                                <div className="w-8 h-8 rounded-none bg-white flex items-center justify-center p-1 border border-white/20 shrink-0">
                                                                    <img src={brand.logo_url} alt={brand.name} className="w-full h-full object-contain" />
                                                                </div>
                                                            )}
                                                            <span className="text-[10px] font-black tracking-[0.1em] text-left">{brand.name}</span>
                                                        </div>
                                                        {selectedBrand === brand.name ? (
                                                            <X size={12} className="shrink-0" />
                                                        ) : (
                                                            <div className="w-1.5 h-1.5 shrink-0 rounded-none bg-black opacity-0 group-hover:opacity-100 transition-opacity" />
                                                        )}
                                                    </button>
                                                ))}
                                        </div>
                                    </div>
                                )}

                                {/* Size Filter Panel */}
                                {isSizeFilterOpen && (
                                    <div className="absolute top-[110%] left-0 right-0 p-6 bg-white border border-black/5 rounded-none w-full xl:w-[450px] z-[50] shadow-[0_30px_100px_rgba(0,0,0,0.12)] animate-in fade-in slide-in-from-top-4 duration-500 xl:left-auto xl:right-0">
                                        <div className="flex justify-between items-center mb-6">
                                            <h4 className="text-[10px] font-black tracking-[0.3em] text-[#999] uppercase">SELECCIONAR TALLE</h4>
                                            {selectedSize && (
                                                <button
                                                    onClick={() => { setSelectedSize(null); setIsSizeFilterOpen(false); }}
                                                    className="flex items-center gap-2 px-4 py-2 rounded-none bg-red-500/10 text-red-500 text-[9px] font-black tracking-widest hover:bg-red-500 hover:text-white transition-all border border-red-500/20 uppercase"
                                                >
                                                    <X size={12} /> QUITAR FILTRO
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {availableSizes.map(size => (
                                                <button
                                                    key={size}
                                                    onClick={() => { setSelectedSize(selectedSize === size ? null : size); setIsSizeFilterOpen(false); }}
                                                    className={`min-w-[45px] h-10 flex items-center justify-center rounded-none text-[10px] font-black border transition-all ${selectedSize === size
                                                        ? 'bg-black text-white border-black'
                                                        : 'bg-black/5 text-[var(--color-text)] border-[var(--color-text)]/10 hover:border-black/30 hover:bg-black/10'
                                                        }`}
                                                >
                                                    {size}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Category Filter Panel */}
                                {isCategoryFilterOpen && (
                                    <div className="absolute top-[110%] left-0 right-0 p-6 bg-white border border-black/5 rounded-none w-full xl:w-[550px] z-[50] shadow-[0_30px_100px_rgba(0,0,0,0.12)] animate-in fade-in slide-in-from-top-4 duration-500 xl:left-auto xl:right-0">
                                        <div className="flex justify-between items-center mb-6">
                                            <h4 className="text-[10px] font-black tracking-[0.3em] text-[#999] uppercase">SELECCIONAR CATEGORÍA</h4>
                                            {selectedCategory && (
                                                <button
                                                    onClick={() => {
                                                        const params = new URLSearchParams(searchParams);
                                                        params.delete('categoria');
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsCategoryFilterOpen(false);
                                                    }}
                                                    className="flex items-center gap-2 px-4 py-2 rounded-none bg-red-500/10 text-red-500 text-[9px] font-black tracking-widest hover:bg-red-500 hover:text-white transition-all border border-red-500/20 uppercase"
                                                >
                                                    <X size={12} /> QUITAR FILTRO
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
                                            {selectedCategory?.toLowerCase() === 'cafeteria' ? (
                                                ['BIALETTI', 'STANLEY'].map(brand => {
                                                    const isActive = selectedBrand?.toUpperCase() === brand;
                                                    return (
                                                        <button
                                                            key={brand}
                                                            onClick={() => {
                                                                const params = new URLSearchParams(searchParams);
                                                                if (isActive) params.delete('marca');
                                                                else params.set('marca', brand);
                                                                navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                                setIsCategoryFilterOpen(false);
                                                            }}
                                                            className={`w-full px-4 py-2.5 flex items-center justify-between rounded-none text-[10px] font-black border transition-all uppercase tracking-[0.15em] group ${isActive
                                                                ? 'bg-black text-white border-black'
                                                                : 'bg-black/5 text-[var(--color-text)] border-[var(--color-text)]/10 hover:border-black/30 hover:bg-black/10'
                                                            }`}
                                                        >
                                                            <span>{brand}</span>
                                                            {isActive ? <X size={12} /> : <div className="w-1.5 h-1.5 rounded-none bg-black opacity-0 group-hover:opacity-100 transition-opacity" />}
                                                        </button>
                                                    );
                                                })
                                            ) : (
                                                availableCategories.filter(cat => {
                                                    if (!selectedGender) return true;
                                                    return products.some(p => {
                                                        const catMatch = (p.category as any)?.trim() === cat;
                                                        if (!catMatch) return false;
                                                        const g = selectedGender.toLowerCase();
                                                        return p.features?.some((f: string) => f?.toLowerCase() === g);
                                                    });
                                                }).map(category => (
                                                    <button
                                                        key={category}
                                                        onClick={() => {
                                                            const newCat = selectedCategory === category ? '' : category;
                                                            const params = new URLSearchParams(searchParams);
                                                            if (newCat) params.set('categoria', newCat);
                                                            else params.delete('categoria');
                                                            navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                            setIsCategoryFilterOpen(false);
                                                        }}
                                                        className={`w-full px-4 py-2.5 flex items-center justify-between rounded-none text-[10px] font-black border transition-all uppercase tracking-[0.15em] group ${selectedCategory === category
                                                            ? 'bg-black text-white border-black'
                                                            : 'bg-black/5 text-[var(--color-text)] border-[var(--color-text)]/10 hover:border-black/30 hover:bg-black/10'
                                                            }`}
                                                    >
                                                        <span>{category}</span>
                                                        {selectedCategory === category && <X size={12} />}
                                                        {selectedCategory !== category && (
                                                            <div className="w-1.5 h-1.5 rounded-none bg-black opacity-0 group-hover:opacity-100 transition-opacity" />
                                                        )}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Sort Order Filter Panel */}
                                {isOrderFilterOpen && (
                                    <div className="absolute top-[110%] left-0 right-0 p-4 bg-white border border-black/5 rounded-none w-full xl:w-[350px] z-[50] shadow-[0_30px_100px_rgba(0,0,0,0.12)] animate-in fade-in slide-in-from-top-4 duration-500 xl:left-auto xl:right-0">
                                        <div className="flex justify-between items-center mb-4">
                                            <h4 className="text-[9px] font-black tracking-[0.2em] text-[#999] uppercase">ORDENAR POR</h4>
                                            {selectedOrder && (
                                                <button
                                                    onClick={() => {
                                                        const params = new URLSearchParams(searchParams);
                                                        params.delete('orden');
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsOrderFilterOpen(false);
                                                    }}
                                                    className="text-[8px] font-black text-red-500 uppercase hover:text-white transition-colors"
                                                >
                                                    REINICIAR
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-2">
                                            {[
                                                { id: 'descuento-mayor', label: '% MAYOR DESCUENTO' },
                                                { id: 'descuento-menor', label: '% MENOR DESCUENTO' }
                                            ].map(option => (
                                                <button
                                                    key={option.id}
                                                    onClick={() => {
                                                        const params = new URLSearchParams(searchParams);
                                                        params.set('orden', option.id);
                                                        navigate(`/?${params.toString()}`, { replace: true, preventScrollReset: true });
                                                        setIsOrderFilterOpen(false);
                                                    }}
                                                    className={`w-full px-4 py-3 flex items-center justify-between rounded-none text-[9px] font-black border transition-all uppercase tracking-[0.1em] ${selectedOrder === option.id
                                                        ? 'bg-black text-white border-black'
                                                        : 'bg-white text-[var(--color-text)] border-[var(--color-text)]/20 hover:border-black'
                                                        }`}
                                                >
                                                    <span>{option.label}</span>
                                                    {selectedOrder === option.id && <X size={10} />}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                            </div>
                        </div>
                    </div>

                    {filteredProducts.length === 0 ? (
                        <div className="text-center py-32 opacity-50 min-h-[50vh]">
                            <p className="text-xl font-bold tracking-[0.2em] uppercase mb-4 text-[var(--color-text)]">No se encontraron productos</p>
                            <p className="text-[var(--color-text)] italic tracking-widest text-sm uppercase font-medium">Intenta con otros filtros de búsqueda.</p>
                        </div>
                    ) : (!selectedBrand && !selectedGender && !selectedCategory && !searchQuery) ? (
                        (() => {
                            const isBottom = (p: any) => { const cat = (p.category || '').toUpperCase(); return cat.includes('ACCESORIO') || cat.includes('CALZADO') || cat.includes('BOLSO') || cat.includes('CARTERA'); };
                            const isAbrigo = (p: any) => { const cat = (p.category || '').toUpperCase(); return cat.includes('ABRIGO') || cat.includes('CAMPERA') || cat.includes('PAÑO') || cat.includes('PILOTO'); };
                            const getGenders = (p: any) => (p.features || []).map((f: string) => f?.toLowerCase());

                            // Prioriza los abrigos más caros al frente de cada cola de género
                            const byAbrigoCaroFirst = (a: any, b: any) => {
                                const aAb = isAbrigo(a) ? 1 : 0;
                                const bAb = isAbrigo(b) ? 1 : 0;
                                if (aAb !== bAb) return bAb - aAb;
                                return (b.price || 0) - (a.price || 0);
                            };

                            // Dentro de cada grupo arranca Mujer, después Hombre, después el resto
                            // (unisex / sin género) y los accesorios al final de ese grupo.
                            const buildGroupOrder = (items: any[]) => {
                                const clothing = items.filter(p => !isBottom(p));
                                const accessories = items.filter(p => isBottom(p));
                                const isMujer = (p: any) => getGenders(p).includes('mujer');
                                const isHombre = (p: any) => !isMujer(p) && getGenders(p).includes('hombre');
                                const mujer = clothing.filter(isMujer).sort(byAbrigoCaroFirst);
                                const hombre = clothing.filter(isHombre).sort(byAbrigoCaroFirst);
                                const otros = clothing.filter(p => !isMujer(p) && !isHombre(p)).sort(byAbrigoCaroFirst);
                                return [...mujer, ...hombre, ...otros, ...accessories];
                            };

                            // Arrancan en Toda la Colección la ropa de verano y los ingresos recientes
                            // (Perramus y Hunter intercalados, shorts, demás marcas; lo más nuevo
                            // primero: filteredProducts ya viene así ordenado), y después los
                            // accesorios nuevos. Luego "Anticipo SS27" y la temporada de invierno (OI)
                            // relegada al final de todo.
                            // Todo lo de invierno (OI), aunque sea un ingreso reciente o un
                            // accesorio, va abajo de todo y no se mezcla con lo de verano: las
                            // filas por marca se arman por separado para cada parte.
                            const summerSide = filteredProducts.filter((p: any) => !isWinterProduct(p));
                            const winterSide = filteredProducts.filter((p: any) => isWinterProduct(p));
                            const recentItems = [
                                ...orderNewArrivals(summerSide.filter((p: any) => getStoreTier(p) === 0)),
                                ...summerSide.filter((p: any) => getStoreTier(p) === 1),
                            ];
                            const notRecent = summerSide.filter((p: any) => getStoreTier(p) >= 2);
                            const anticipoAll = notRecent.filter((p: any) => p.isAnticipoSS27);
                            const anticipoItems = [
                                ...anticipoAll.filter((p: any) => getGenders(p).includes('mujer')),
                                ...anticipoAll.filter((p: any) => !getGenders(p).includes('mujer')),
                            ];
                            const restProducts = notRecent.filter((p: any) => !p.isAnticipoSS27);

                            const ordered = [
                                ...arrangeBrandRows([...recentItems, ...anticipoItems, ...buildGroupOrder(restProducts)], gridCols),
                                ...arrangeBrandRows(buildGroupOrder(winterSide), gridCols),
                            ];
                            const visible = ordered.slice(0, visibleProductsCount);

                            return (
                                <>
                                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-0.5 sm:gap-6 gap-y-4 sm:gap-y-12 min-h-[50vh]">
                                        {visible.map(product => (
                                            <ProductCard key={product.id} product={product} onAddToCart={addToCart} onOpenDetail={(p) => openProduct(p)} isFavorite={favorites.includes(product.id)} onToggleFavorite={toggleFavorite} />
                                        ))}
                                    </div>
                                    {visibleProductsCount < ordered.length && (
                                        <div className="flex flex-col items-center gap-3 mt-12">
                                            <p className="text-[10px] tracking-[0.2em] uppercase text-[#999]">
                                                Mostrando {visible.length} de {ordered.length}
                                            </p>
                                            <button
                                                onClick={(e) => { setVisibleProductsCount(v => v + PRODUCTS_PAGE_SIZE); e.currentTarget.blur(); }}
                                                className="px-10 py-4 border border-black text-black text-[10px] font-black tracking-[0.3em] uppercase invert-hover-btn transition-all"
                                            >
                                                Seguir cargando productos
                                            </button>
                                        </div>
                                    )}
                                </>
                            );
                        })()
                    ) : (
                        (() => {
                            // Sin un orden elegido por el cliente, la grilla va por grupos
                            // (getStoreTier): ropa/calzado de verano o nuevos (Perramus, Hunter, shorts,
                            // demás marcas; Perramus y Hunter intercalados), accesorios nuevos, ropa/calzado
                            // del resto, accesorios del resto. Dentro de los nuevos se respeta la
                            // fecha; en Hombre/Mujer, dentro del resto va primero la temporada
                            // nueva (Anticipo SS27) y la de invierno (OI) al final.
                            const ordered = selectedOrder ? [...filteredProducts] : [...filteredProducts].sort((a, b) => {
                                const tierA = getStoreTier(a);
                                const tierB = getStoreTier(b);
                                if (tierA !== tierB) return tierA - tierB;
                                if (tierA < 2 || !selectedGender) return 0;
                                const aAnticipo = a.isAnticipoSS27 ? 0 : 1;
                                const bAnticipo = b.isAnticipoSS27 ? 0 : 1;
                                if (aAnticipo !== bAnticipo) return aAnticipo - bAnticipo;
                                const isInvierno = (p: any) => (p.season || '').toUpperCase().startsWith('OI') ? 1 : 0;
                                return isInvierno(a) - isInvierno(b);
                            });
                            if (!selectedOrder) {
                                const top = orderNewArrivals(ordered.filter(p => getStoreTier(p) === 0));
                                ordered.splice(0, top.length, ...top);
                            }
                            // En la página de una marca se mezclan los artículos (que no queden
                            // todos los colores de uno juntos), grupo por grupo.
                            if (selectedBrand && !selectedOrder && !searchQuery) {
                                const mixed = [0, 1, 2, 3].flatMap(tier =>
                                    spreadSimilarProducts(ordered.filter(p => getStoreTier(p) === tier)));
                                ordered.splice(0, ordered.length, ...mixed);
                            }
                            // Sin un orden elegido por el cliente, todo lo de invierno (OI) va
                            // abajo de todo, sin mezclarse con lo de verano.
                            if (!selectedOrder) {
                                const summer = ordered.filter(p => !isWinterProduct(p));
                                const winter = ordered.filter(p => isWinterProduct(p));
                                // Fuera de la página de una marca: filas Perramus / Hunter / Perramus / Nautica,
                                // armadas por separado para verano e invierno.
                                const rows = (list: typeof ordered) => (!selectedBrand && !searchQuery ? arrangeBrandRows(list, gridCols) : list);
                                ordered.splice(0, ordered.length, ...rows(summer), ...rows(winter));
                            }
                            const visible = ordered.slice(0, visibleProductsCount);

                            return (
                                <div>
                                    {selectedCategory?.toLowerCase() === 'cafeteria' && (
                                        <div style={{ position: 'relative', width: '100%', minHeight: '180px', marginBottom: '2rem', background: '#1a2a1a', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
                                            <img src="/IMG_3793.PNG" alt="Monacle Speciality Coffee" style={{ maxHeight: '120px', maxWidth: '80%', objectFit: 'contain' }} />
                                        </div>
                                    )}
                                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-0.5 sm:gap-6 gap-y-4 sm:gap-y-12 min-h-[50vh]">
                                        {visible.map(product => (
                                            <ProductCard key={product.id} product={product} onAddToCart={addToCart} onOpenDetail={(p) => openProduct(p)} isFavorite={favorites.includes(product.id)} onToggleFavorite={toggleFavorite} />
                                        ))}
                                    </div>
                                    {visibleProductsCount < ordered.length && (
                                        <div ref={autoLoadSentinelRef} className="flex justify-center py-12">
                                            <Loader className="animate-spin text-black/30" size={24} />
                                        </div>
                                    )}
                                </div>
                            );
                        })()
                    )}
                </section>
                </>
                )}
            </main>


                {/* Footer */}
                <footer className="bg-[var(--color-background-alt)] text-[var(--color-text)] border-t border-[var(--color-border)]">

                    {/* Join Us — newsletter */}
                    <div className="max-w-xl mx-auto text-center py-16 px-6">
                        <h2 className="font-heading text-2xl md:text-3xl font-black tracking-[0.3em] uppercase mb-3">Join Us</h2>
                        <p className="text-[11px] font-bold tracking-[0.3em] uppercase mb-2">Suscribite al Newsletter</p>
                        <p className="text-[10px] text-[var(--color-text-muted)] tracking-[0.15em] uppercase mb-8 leading-relaxed">
                            Beneficios exclusivos
                        </p>
                        {footerSubStatus === 'success' ? (
                            <div className="flex items-center justify-center gap-3 py-4 border-y border-[#e0e0e0]">
                                <span className="text-black text-lg">✓</span>
                                <span className="text-[10px] font-semibold tracking-[0.3em] text-black uppercase">¡Bienvenido/a al Club Multibrand!</span>
                            </div>
                        ) : (
                            <form onSubmit={handleFooterSubscribe} className="space-y-4 text-left">
                                <div className="flex items-center border border-[var(--color-border)] focus-within:border-black/40 transition-colors">
                                    <input
                                        type="email"
                                        value={footerEmail}
                                        onChange={e => setFooterEmail(e.target.value)}
                                        placeholder="Ingresá tu correo electrónico"
                                        required
                                        className="flex-1 bg-[var(--color-background)] px-4 py-3 text-[10px] font-medium tracking-[0.2em] uppercase focus:outline-none placeholder:text-[var(--color-text-muted)]/60"
                                    />
                                    <button
                                        type="submit"
                                        disabled={footerSubStatus === 'loading'}
                                        aria-label="Suscribirme"
                                        className="px-4 py-3 bg-[var(--color-background)] text-[var(--color-text)] hover:text-black transition-colors disabled:opacity-50"
                                    >
                                        {footerSubStatus === 'loading' ? '...' : <ArrowRight size={16} />}
                                    </button>
                                </div>
                                <p className="text-[9px] font-bold tracking-[0.3em] uppercase text-[#999] text-center pt-2">Tu cumpleaños (opcional)</p>
                                <div className="grid grid-cols-2 gap-3">
                                    <select
                                        value={footerBirthDay}
                                        onChange={e => setFooterBirthDay(e.target.value)}
                                        className="bg-[var(--color-background)] border border-[var(--color-border)] px-4 py-3 text-[10px] font-medium tracking-[0.2em] uppercase focus:outline-none"
                                    >
                                        <option value="">Día</option>
                                        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                                            <option key={d} value={String(d)}>{d}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={footerBirthMonth}
                                        onChange={e => setFooterBirthMonth(e.target.value)}
                                        className="bg-[var(--color-background)] border border-[var(--color-border)] px-4 py-3 text-[10px] font-medium tracking-[0.2em] uppercase focus:outline-none"
                                    >
                                        <option value="">Mes</option>
                                        {['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => (
                                            <option key={m} value={String(i + 1)}>{m}</option>
                                        ))}
                                    </select>
                                </div>
                            </form>
                        )}
                    </div>

                    {/* Envíos / Cambios / Pagos / Pick-up */}
                    <div className="border-y border-[var(--color-border)] grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 divide-[var(--color-border)]">
                        {[
                            { icon: Truck, title: 'Envíos a todo el país', desc: 'Recibí tu pedido sin moverte de tu casa' },
                            { icon: RefreshCw, title: 'Cambios y devoluciones', desc: 'Realizá tu primer cambio o devolución sin cargo' },
                            { icon: CreditCard, title: 'Medios de pago', desc: 'Aboná en cuotas sin interés, transferencia o efectivo' },
                            { icon: MapPin, title: 'Pick-up point', desc: 'Podés solicitar que enviemos tu pedido y retirarlo personalmente en nuestros stores habilitados', onClick: () => setIsLocationsOpen(true) },
                        ].map(({ icon: Icon, title, desc, onClick }) => (
                            <div
                                key={title}
                                onClick={onClick}
                                className={`p-6 md:p-8 flex flex-col gap-3 text-left ${onClick ? 'cursor-pointer hover:bg-black/[0.03] transition-colors' : ''}`}
                            >
                                <Icon size={26} strokeWidth={1.2} />
                                <p className="text-[10px] font-black tracking-[0.15em] uppercase">{title}</p>
                                <p className="text-[9px] text-[var(--color-text-muted)] tracking-[0.05em] uppercase leading-relaxed">{desc}</p>
                            </div>
                        ))}
                    </div>

                    {/* Links */}
                    <div className="max-w-screen-2xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-10 py-16 px-6">
                        <div>
                            <h5 className="text-[11px] font-semibold tracking-[0.5em] text-[#999] mb-6 uppercase">Contacto</h5>
                            <div className="space-y-5">
                                <a href="mailto:admteruzyolanda@gmail.com" className="flex items-start gap-4 group">
                                    <Mail size={16} strokeWidth={1.5} className="text-[var(--color-text-muted)] group-hover:text-black transition-colors flex-shrink-0 mt-0.5" />
                                    <span className="text-[10px] font-medium tracking-[0.2em] text-[var(--color-text-muted)] group-hover:text-[var(--color-text)] transition-colors uppercase break-all">admteruzyolanda@gmail.com</span>
                                </a>
                                <a href="https://wa.me/5493412175258" target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 group">
                                    <Phone size={16} strokeWidth={1.5} className="text-[var(--color-text-muted)] group-hover:text-[#25D366] transition-colors" />
                                    <span className="text-[10px] font-medium tracking-[0.2em] text-[var(--color-text-muted)] group-hover:text-[var(--color-text)] transition-colors uppercase">3412175258</span>
                                </a>
                            </div>
                        </div>

                        <div>
                            <h5 className="text-[11px] font-semibold tracking-[0.5em] text-[#999] mb-6 uppercase">Tienda</h5>
                            <ul className="space-y-5 text-[10px] font-medium tracking-[0.2em] text-[var(--color-text-muted)] uppercase">
                                <li><Link to="/como-comprar" className="hover:text-[var(--color-text)] transition-colors">Cómo comprar</Link></li>
                                <li><Link to="/envios" className="hover:text-[var(--color-text)] transition-colors">Método de envío</Link></li>
                                <li><Link to="/preguntas-frecuentes" className="hover:text-[var(--color-text)] transition-colors">Formas de pago</Link></li>
                                <li><Link to="/arrepentimiento" className="hover:text-[var(--color-text)] transition-colors">Cambios y devoluciones</Link></li>
                                <li>
                                    <button onClick={() => setIsLocationsOpen(true)} className="hover:text-[var(--color-text)] transition-colors text-left">Locales</button>
                                </li>
                            </ul>
                        </div>

                        <div>
                            <h5 className="text-[11px] font-semibold tracking-[0.5em] text-[#999] mb-6 uppercase">Ayuda</h5>
                            <ul className="space-y-5 text-[10px] font-medium tracking-[0.2em] text-[var(--color-text-muted)] uppercase">
                                <li><Link to="/preguntas-frecuentes" className="hover:text-[var(--color-text)] transition-colors">Preguntas frecuentes</Link></li>
                                <li>
                                    <button onClick={() => setIsAuthOpen(true)} className="hover:text-[var(--color-text)] transition-colors text-left">Creá tu cuenta</button>
                                </li>
                                <li><Link to="/politicas-de-privacidad" className="hover:text-[var(--color-text)] transition-colors">Políticas de privacidad</Link></li>
                                <li><Link to="/arrepentimiento" className="hover:text-[var(--color-text)] transition-colors">Arrepentimiento de compra</Link></li>
                            </ul>
                        </div>

                        <div>
                            <h5 className="text-[11px] font-semibold tracking-[0.5em] text-[#999] mb-6 uppercase">Seguinos en</h5>
                            <div className="space-y-5">
                                <a href="https://www.instagram.com/perramusrosario/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 group">
                                    <Instagram size={16} strokeWidth={1.5} className="text-[var(--color-text-muted)] group-hover:text-[#E4405F] transition-colors" />
                                    <span className="text-[10px] font-medium tracking-[0.2em] text-[var(--color-text-muted)] group-hover:text-[var(--color-text)] transition-colors uppercase">@perramusrosario</span>
                                </a>
                            </div>
                        </div>
                    </div>

                    <div className="pt-10 pb-24 px-6 border-t border-[var(--color-border)] text-center space-y-3">
                        <p className="text-[10px] text-[var(--color-text-muted)] tracking-[0.4em] font-medium uppercase">
                            AGUSTIN MASOERO — CUIT: 20-29140387-6 — RESPONSABLE INSCRIPTO
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)] tracking-[0.3em] font-medium uppercase">
                            Córdoba 1543, Rosario, Santa Fe
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)]/60 tracking-[0.8em] font-medium uppercase">ESTABLISHED 2026 — ROSARIO / SANTA FE</p>
                        <a
                            href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-[8px] text-[var(--color-text-muted)] hover:text-black tracking-[0.2em] font-medium uppercase transition-colors"
                        >
                            Defensa del Consumidor
                        </a>
                        <p className="text-[8px] text-[#999] tracking-[0.2em] font-medium mb-4">Diseño web Sonia Etchevarne</p>
                        
                        <div className="flex justify-center pt-2">
                             <a
                                href="https://qr.afip.gob.ar/?qr=20291403876"
                                target="_F960AFIPInfo"
                                rel="noopener noreferrer"
                                title="Datos Fiscales — ARCA"
                                className="opacity-40 hover:opacity-100 transition-opacity"
                            >
                                <img
                                    src="https://www.afip.gob.ar/images/f960/DATAWEB.jpg"
                                    alt="QR ARCA"
                                    className="w-7 h-7 mx-auto"
                                />
                            </a>
                        </div>
                    </div>
                </footer>

            <CartDrawer
                isOpen={isCartOpen}
                onClose={() => setIsCartOpen(false)}
                items={cart}
                onRemove={removeFromCart}
                onUpdateQty={updateQuantity}
                onCheckout={() => {
                    setIsCartOpen(false);
                    setIsCheckoutOpen(true);
                }}
            />

            <CheckoutModal
                isOpen={isCheckoutOpen}
                onClose={() => setIsCheckoutOpen(false)}
                onConfirm={handleCheckoutConfirm}
                total={cart.reduce((sum, item) => sum + (item.originalPrice || item.price) * item.quantity, 0)}
            />

            {successOrderData && (
                <OrderSuccessModal
                    order={successOrderData.order}
                    bankDetails={successOrderData.bankDetails}
                    whatsappNumber={successOrderData.whatsappNumber}
                    whatsappMsg={successOrderData.whatsappMsg}
                    onClose={() => setSuccessOrderData(null)}
                />
            )}

            <CustomerAuthModal
                isOpen={isAuthOpen}
                onClose={() => setIsAuthOpen(false)}
                onLoginSuccess={(user) => setCustomer(user)}
            />

            <StoreLocationsModal
                isOpen={isLocationsOpen}
                onClose={() => setIsLocationsOpen(false)}
            />

            <FavoritesDrawer
                isOpen={isFavoritesOpen}
                onClose={() => setIsFavoritesOpen(false)}
                favorites={products.filter(p => favorites.includes(p.id))}
                onRemoveFavorite={toggleFavorite}
                onOpenDetail={(p) => openProduct(p)}
            />

            <PopularDrawer
                isOpen={isPopularOpen}
                onClose={() => setIsPopularOpen(false)}
                products={popularProducts}
                onOpenDetail={(p) => openProduct(p)}
            />

            {popularProducts.length > 0 && (
                <button
                    onClick={() => setIsPopularOpen(true)}
                    aria-label="Ver productos más populares"
                    style={{
                        position: 'fixed',
                        bottom: '28px',
                        left: '28px',
                        zIndex: 9999,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '52px',
                        height: '52px',
                        background: '#e60000',
                        color: '#fff',
                        borderRadius: '50%',
                        boxShadow: '0 4px 24px rgba(230,0,0,0.45)',
                        border: 'none',
                        cursor: 'pointer',
                    }}
                >
                    <Flame size={22} fill="white" />
                </button>
            )}

            {
                selectedProduct && (
                    <ProductDetail
                        product={selectedProduct}
                        isOpen={!!selectedProduct}
                        onClose={() => closeProduct()}
                        onAddToCart={(p, size, color) => {
                            addToCart(p, size, color);
                            setTimeout(() => {
                                closeProduct();
                                setIsCartOpen(true);
                            }, 800);
                        }}
                        isFavorite={favorites.includes(selectedProduct.id)}
                        onToggleFavorite={toggleFavorite}
                        onSelectSku={openProductBySku}
                    />
                )
            }
            <NewsletterModal />
        </div >
    );
};

export default Store;
