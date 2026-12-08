
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ShoppingBag, Check, ChevronDown, Heart, Share2, Instagram } from 'lucide-react';
import { shareToInstagram } from '../lib/instagramShare';
import { Product } from '../types';
import { COLOR_MAP, SIZE_ORDER, sortSizes } from '../lib/constants';
import { useSettings } from '../context/SettingsContext';
import { getProductPricing } from '../lib/pricing';
import { getBaseSku, aliasSkusFor } from '../lib/products';
import { supabase } from '../lib/supabase';

interface ProductDetailProps {
    product: Product;
    isOpen: boolean;
    onClose: () => void;
    onAddToCart: (p: Product, size?: string, color?: string) => void;
    isFavorite?: boolean;
    onToggleFavorite?: (id: string) => void;
    onSelectSku?: (sku: string) => void;
}

interface ColorSibling {
    sku: string;
    color: string;
    image: string;
    inStock: boolean;
}

const ProductDetail: React.FC<ProductDetailProps> = ({ product, isOpen, onClose, onAddToCart, isFavorite, onToggleFavorite, onSelectSku }) => {
    const { settings } = useSettings();
    const [currentImgIndex, setCurrentImgIndex] = useState(0);
    const transferDiscount = settings.transfer_discount || 15;
    const [selectedSize, setSelectedSize] = useState('');
    const [selectedColor, setSelectedColor] = useState('');
    const [added, setAdded] = useState(false);
    const [zoomPos, setZoomPos] = useState({ x: 0, y: 0 });
    const [isZooming, setIsZooming] = useState(false);
    const rafRef = useRef<number | null>(null);
    // Stock fresco de Supabase al abrir la ficha, para no depender del snapshot inicial
    // del catálogo (que puede tener horas de antigüedad y mostrar talles ya sin stock).
    const [liveVariants, setLiveVariants] = useState<Product['variants'] | null>(null);

    useEffect(() => {
        if (!isOpen || !product?.id) { setLiveVariants(null); return; }
        let cancelled = false;
        setLiveVariants(null);
        (async () => {
            let { data, error }: { data: any; error: any } = await supabase
                .from('product_variants')
                .select('id, size, color, color_code, stock, has_defect')
                .eq('product_id', product.id);
            if (error) {
                // La columna has_defect puede no existir todavía (migración pendiente):
                // reintentamos sin ella para al menos tener el stock fresco.
                ({ data, error } = await supabase
                    .from('product_variants')
                    .select('id, size, color, color_code, stock')
                    .eq('product_id', product.id));
            }
            if (!cancelled && !error && data) setLiveVariants(data as any);
        })();
        return () => { cancelled = true; };
    }, [isOpen, product?.id]);

    const effectiveVariants = liveVariants ?? product.variants ?? [];

    // Otros colores del mismo artículo (productos publicados con el mismo código base)
    const [colorSiblings, setColorSiblings] = useState<ColorSibling[]>([]);
    useEffect(() => {
        const baseSku = getBaseSku(product?.sku);
        if (!isOpen || !baseSku) { setColorSiblings([]); return; }
        let cancelled = false;
        (async () => {
            const { data, error } = await supabase
                .from('products')
                .select('sku, name, image_url, images:product_images(url, is_primary, sort_order), variants:product_variants(color, stock)')
                .eq('is_published', true)
                .or('is_active.eq.true,is_active.is.null')
                .or([`sku.ilike.${baseSku}%`, ...aliasSkusFor(baseSku).map(s => `sku.eq.${s}`)].join(','))
                .limit(30);
            if (cancelled || error || !data) return;
            const siblings: ColorSibling[] = (data as any[])
                .filter(p => getBaseSku(p.sku) === baseSku && !/prueba|test/i.test(p.name || ''))
                .map(p => {
                    const images = [...(p.images || [])].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
                    const primary = images.find((img: any) => img.is_primary) || images[0];
                    // Sin color cargado: se toma del nombre ("CAMPERA FILY NEGRA" -> "NEGRA").
                    const nameWords = (p.name || '').toUpperCase().split(/\s+/);
                    let color = p.variants?.find((v: any) => v.color)?.color
                        || (nameWords.length > 2 ? nameWords.slice(2).join(' ') : p.sku.slice(baseSku.length));
                    // Si el color quedó cargado con el nombre completo ("CAMISA ATRANI MARINO"),
                    // se muestra solo la parte del color.
                    const colorUp = String(color).toUpperCase().trim();
                    if (nameWords.length > 2 && colorUp.startsWith(nameWords.slice(0, 2).join(' ') + ' ')) {
                        color = colorUp.slice(nameWords.slice(0, 2).join(' ').length).trim();
                    }
                    return {
                        sku: p.sku,
                        color,
                        image: p.image_url || primary?.url || '',
                        inStock: (p.variants || []).some((v: any) => (v.stock || 0) > 0),
                    };
                })
                .sort((a, b) => a.sku.localeCompare(b.sku));
            setColorSiblings(siblings.length > 1 ? siblings : []);
        })();
        return () => { cancelled = true; };
    }, [isOpen, product?.sku]);

    // Reset image index and selections when product o modal visibility changes
    useEffect(() => {
        if (isOpen) {
            const variantsWithStock = effectiveVariants.filter(v => !v.has_defect && (v.stock || 0) > 0);
            setCurrentImgIndex(0);
            setSelectedSize('');
            setSelectedColor(variantsWithStock[0]?.color || '');
            setAdded(false);
        }
    }, [isOpen, product, liveVariants]);

    const totalStock = effectiveVariants.reduce((acc, v) => acc + (v.has_defect ? 0 : v.stock), 0);
    const isOutOfStock = totalStock === 0;

    if (!isOpen) return null;

    // Simplified version: just all images from imageObjects if they exist
    const imageList = useMemo(() => {
        if (!product.imageObjects || product.imageObjects.length === 0) {
            return (product.images && product.images.length > 0 ? product.images : [product.image]).map(url => ({
                url,
                color: '',
                inStock: true
            }));
        }

        const colorStock = effectiveVariants.reduce((acc: Record<string, number>, v) => {
            const color = (v.color || '').trim().toLowerCase();
            acc[color] = (acc[color] || 0) + (v.has_defect ? 0 : (v.stock || 0));
            return acc;
        }, {});

        // Debug log to ensure match
        // console.log('Color Stock:', colorStock);

        return product.imageObjects.map(img => {
            const colorKey = img.color?.trim().toLowerCase();
            const hasExplicitColorMatch = colorKey && colorStock[colorKey] !== undefined;

            return {
                url: img.url,
                color: img.color || '',
                inStock: hasExplicitColorMatch ? (colorStock[colorKey] > 0) : !isOutOfStock
            };
        }).sort((a, b) => (a.inStock === b.inStock ? 0 : a.inStock ? -1 : 1));
    }, [product, effectiveVariants]);

    // Filter out images that are out of stock
    // Only show them if the ENTIRE product is out of stock (availableImages is empty)
    const availableImages = imageList.filter(img => img.inStock);
    const finalImageList = availableImages.length > 0 ? availableImages : imageList;

    const images = finalImageList.map(img => img.url);

    // ... (rest of filtering code for colors/sizes if needed)
    const variantsWithStock = effectiveVariants.filter(v => !v.has_defect && (v.stock || 0) > 0);

    // Available colors (with codes for swatches)
    const colorOptions = useMemo(() => {
        const options: { name: string, code: string }[] = [];
        const seen = new Set();

        variantsWithStock.forEach(v => {
            if (v.color && !seen.has(v.color)) {
                seen.add(v.color);
                options.push({
                    name: v.color,
                    code: v.color_code || (COLOR_MAP as any)[v.color.toLowerCase().trim()] || '#CCCCCC'
                });
            }
        });
        return options;
    }, [variantsWithStock]);

    // Available sizes (filtered by color if one is selected)
    const sizes = useMemo(() => {
        let filteredVariants = variantsWithStock;
        if (selectedColor) {
            filteredVariants = variantsWithStock.filter(v => v.color === selectedColor);
        }
        const normalize = (s: string) => s?.toUpperCase() === '2X' ? '2XL' : s?.toUpperCase() === '3X' ? '3XL' : s?.toUpperCase() === '4X' ? '4XL' : s;
        return Array.from(new Set(filteredVariants.map(v => normalize(v.size))))
            .filter(Boolean)
            .sort(sortSizes);
    }, [variantsWithStock, selectedColor]);

    // Reset selected size if it's not available in the newly selected color
    useEffect(() => {
        if (selectedColor && selectedSize) {
            const isAvailable = variantsWithStock.some(v => v.color === selectedColor && v.size === selectedSize);
            if (!isAvailable) {
                setSelectedSize('');
            }
        }
    }, [selectedColor, variantsWithStock]);

    const [addError, setAddError] = useState('');
    const [checkingStock, setCheckingStock] = useState(false);

    const handleAddToCart = async () => {
        setAddError('');
        setCheckingStock(true);
        try {
            // Verificación final en vivo justo antes de agregar, por si el talle se vendió
            // en los segundos desde que se abrió la ficha. Tiene un límite de tiempo corto:
            // si la red anda lenta no queremos trabar el clic, porque igual hay un chequeo
            // definitivo de nuevo al crear el pedido (assertStockAvailable en lib/orders.js).
            const variant = effectiveVariants.find(v => v.size === selectedSize && (!selectedColor || v.color === selectedColor));
            if (variant?.id) {
                const checkStock = async () => {
                    let { data, error } = await supabase.from('product_variants').select('stock, has_defect').eq('id', variant.id).maybeSingle();
                    if (error) {
                        // La columna has_defect puede no existir todavía: reintentamos solo por stock.
                        ({ data, error } = await supabase.from('product_variants').select('stock').eq('id', variant.id).maybeSingle());
                    }
                    return { data, error };
                };
                const timeout = new Promise<{ data: null; error: null }>(resolve =>
                    setTimeout(() => resolve({ data: null, error: null }), 1500)
                );
                const { data, error } = await Promise.race([checkStock(), timeout]);

                if (!error && data && (data.has_defect || (data.stock || 0) <= 0)) {
                    setAddError('Este talle ya no tiene stock disponible.');
                    setLiveVariants(prev => (prev || effectiveVariants).map(v => v.id === variant.id ? { ...v, stock: 0 } : v));
                    setSelectedSize('');
                    return;
                }
            }
            onAddToCart({ ...product, variants: effectiveVariants }, selectedSize, selectedColor);
            setAdded(true);
            setTimeout(() => setAdded(false), 2000);
        } finally {
            setCheckingStock(false);
        }
    };

    const handleShare = async () => {
        const shareUrl = product.sku ? `${window.location.origin}/producto/${product.sku}` : window.location.href;
        const shareText = `Mirá este producto: ${product.name}`;

        try {
            if (navigator.share) {
                await navigator.share({
                    title: product.name,
                    text: shareText,
                    url: shareUrl,
                });
                return;
            }
        } catch (error) {
            // El usuario canceló la acción de compartir.
        }

        const fallbackUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
        window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    };

    const [igStatus, setIgStatus] = useState<string | null>(null);
    const handleInstagram = async () => {
        if (igStatus === 'Preparando imagen…') return;
        setIgStatus('Preparando imagen…');
        const url = product.sku ? `${window.location.origin}/producto/${product.sku}` : window.location.href;
        const result = await shareToInstagram({
            imageUrl: images[currentImgIndex] || product.image,
            brand: product.brand || 'Multibrand',
            name: product.name,
            price: getProductPricing(product, transferDiscount).creditPrice,
            url,
        });
        const messages: Record<string, string | null> = {
            shared: null,
            cancelled: null,
            downloaded: 'Imagen descargada y link copiado: subila a Instagram desde el celular',
            error: 'No se pudo preparar la imagen, probá de nuevo',
        };
        const msg = messages[result];
        setIgStatus(msg);
        if (msg) setTimeout(() => setIgStatus(null), 5000);
    };

    const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (rafRef.current) return; // skip si ya hay un frame pendiente
        const rect = e.currentTarget.getBoundingClientRect();
        const clientX = e.clientX;
        const clientY = e.clientY;
        rafRef.current = requestAnimationFrame(() => {
            const x = ((clientX - rect.left) / rect.width) * 100;
            const y = ((clientY - rect.top) / rect.height) * 100;
            setZoomPos({ x, y });
            rafRef.current = null;
        });
    }, []);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-8">
            {/* Overlay */}
            <div
                className="absolute inset-0 bg-[#2C1810]/40 backdrop-blur-md"
                onClick={onClose}
            />

            {/* Modal Container */}
            <div className="relative bg-[var(--color-background)] w-full max-w-5xl h-[100dvh] md:h-[750px] max-h-[100dvh] md:max-h-[95vh] rounded-none md:rounded-[1.5rem] flex flex-col md:flex-row shadow-2xl animate-in fade-in zoom-in duration-300 border-0 md:border md:border-[var(--color-border)] overflow-y-auto overflow-x-hidden md:overflow-hidden">

                {/* Close Button */}
                <button
                    onClick={onClose}
                    className="fixed md:absolute top-4 right-4 z-20 bg-[var(--color-background)]/40 hover:bg-[var(--color-background-alt)] backdrop-blur-md border border-[#DCDCDC]/20 text-[var(--color-text)] p-2 rounded-none transition-all"
                >
                    <X size={20} />
                </button>

                <div className={`w-full md:w-[60%] h-[100dvh] md:h-full shrink-0 relative bg-white flex flex-col md:flex-row overflow-hidden ${isZooming ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}>
                    {/* Thumbnails (Side - Desktop) */}
                    {images.length > 1 && (
                        <div className="hidden md:flex flex-col w-[110px] h-full py-6 px-4 gap-4 overflow-y-auto bg-white border-r border-black/5 no-scrollbar relative">
                            {finalImageList.map((imgData, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => setCurrentImgIndex(idx)}
                                    className={`relative flex-shrink-0 w-full aspect-[3/4] rounded-sm overflow-hidden transition-all duration-300 ${currentImgIndex === idx ? 'ring-2 ring-black ring-offset-2' : 'opacity-60 hover:opacity-100'}`}
                                >
                                    <img
                                        src={imgData.url}
                                        alt="Thumb"
                                        loading="lazy"
                                        className={`w-full h-full object-cover ${imgData.inStock ? '' : 'grayscale'}`}
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            const parent = target.parentElement as HTMLElement;
                                            if (parent) parent.style.display = 'none';
                                        }}
                                    />
                                    {!imgData.inStock && (
                                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center pointer-events-none">
                                            <span className="text-[6px] font-black text-white bg-red-600 px-1 py-0.5 rounded leading-none uppercase">AGOTADO</span>
                                        </div>
                                    )}
                                </button>
                            ))}

                            {/* Down Arrow Indicator */}
                            {images.length > 4 && (
                                <div className="mt-auto pt-6 flex justify-center text-black/40 animate-bounce">
                                    <div className="flex flex-col items-center gap-0">
                                        <div className="w-[1px] h-4 bg-current"></div>
                                        <ChevronDown size={14} className="-mt-1" />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <div
                        className="flex-1 relative overflow-hidden group flex items-center justify-center p-0"
                        onMouseMove={handleMouseMove}
                        onClick={() => setIsZooming(!isZooming)}
                        onTouchStart={(e) => {
                            (e.currentTarget as any).touchStartX = e.touches[0].clientX;
                        }}
                        onTouchEnd={(e) => {
                            const startX = (e.currentTarget as any).touchStartX;
                            if (!startX) return;
                            const endX = e.changedTouches[0].clientX;
                            const diff = startX - endX;
                            if (Math.abs(diff) > 40 && images.length > 1) {
                                if (diff > 0) {
                                    setCurrentImgIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
                                } else {
                                    setCurrentImgIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
                                }
                            }
                        }}
                    >
                        <img
                            src={images[currentImgIndex]}
                            alt={product.name}
                            className={`max-h-full max-w-full object-contain p-0 transition-transform duration-200 ${isZooming ? 'scale-[2.5]' : 'scale-100'} ${!finalImageList[currentImgIndex].inStock ? 'grayscale opacity-50' : ''}`}
                            style={isZooming ? {
                                transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`
                            } : {}}
                            onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = 'none';
                                const container = target.parentElement as HTMLElement;
                                if (container) {
                                    const fallback = document.createElement('div');
                                    fallback.className = 'w-full h-full flex items-center justify-center text-zinc-800 flex-col gap-2';
                                    fallback.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg><span class="text-[8px] uppercase tracking-widest font-black opacity-30">Imagen no disponible</span>';
                                    container.appendChild(fallback);
                                }
                            }}
                        />

                        {!finalImageList[currentImgIndex].inStock && (
                            <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
                                <div className="bg-red-600/90 text-white px-6 py-2 rounded-none font-black text-xs tracking-[0.3em] shadow-xl border border-white/20 uppercase backdrop-blur-sm">
                                    AGOTADO
                                </div>
                            </div>
                        )}

                        {/* Nav Arrows */}
                        {images.length > 1 && (
                            <>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setCurrentImgIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
                                        setIsZooming(false);
                                    }}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 bg-white/90 backdrop-blur text-black p-2 rounded-none shadow-lg hover:bg-black hover:text-white transition-all opacity-0 group-hover:opacity-100 z-20"
                                >
                                    <ChevronLeft size={18} />
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setCurrentImgIndex(prev => (prev === images.length - 1 ? 0 : prev + 1));
                                        setIsZooming(false);
                                    }}
                                    className="absolute right-4 top-1/2 -translate-y-1/2 bg-white/90 backdrop-blur text-black p-2 rounded-none shadow-lg hover:bg-black hover:text-white transition-all opacity-0 group-hover:opacity-100 z-20"
                                >
                                    <ChevronRight size={18} />
                                </button>
                            </>
                        )}
                    </div>

                    {/* Thumbnails (Bottom - Mobile Only) */}
                    {images.length > 1 && (
                        <div className="md:hidden h-20 p-3 flex gap-3 overflow-x-auto bg-zinc-100 border-t border-black/5">
                            {finalImageList.map((imgData, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => setCurrentImgIndex(idx)}
                                    className={`relative w-12 h-12 flex-shrink-0 rounded-none overflow-hidden border-2 transition-all ${currentImgIndex === idx ? 'border-black scale-105 shadow-sm' : 'border-transparent opacity-60 hover:opacity-100'}`}
                                >
                                    <img
                                        src={imgData.url}
                                        alt="Thumb"
                                        loading="lazy"
                                        className={`w-full h-full object-cover ${imgData.inStock ? '' : 'grayscale'}`}
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            const parent = target.parentElement as HTMLElement;
                                            if (parent) parent.style.display = 'none';
                                        }}
                                    />
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Right Side: Info */}
                <div className="w-full md:w-[40%] p-6 md:p-8 md:overflow-y-auto flex flex-col bg-[var(--color-background)] min-h-[50vh]">
                    <div className="flex-1">
                        <div className="mb-1 flex items-center justify-between">
                            <span className="text-[var(--color-text-muted)] uppercase tracking-[0.4em] text-[8px] font-black">{product.brand}</span>
                            {product.features?.some(f => f?.toLowerCase() === 'unisex') && (
                                <span className="bg-black text-white text-[7px] font-black tracking-[0.2em] px-2 py-0.5 border border-black uppercase">Unisex</span>
                            )}
                        </div>
                        {igStatus && (
                            <p className="mb-2 text-[10px] tracking-wide text-[var(--color-text-muted)]" role="status">{igStatus}</p>
                        )}
                        <div className="flex justify-between items-start mb-4">
                            <h2 className="font-heading text-xl md:text-2xl font-bold tracking-tighter text-[var(--color-text)] uppercase leading-none break-words pr-4">{product.name}</h2>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleShare();
                                    }}
                                    className="transition-colors flex-shrink-0 text-[var(--color-text)]/50 hover:text-[var(--color-text)]"
                                    aria-label="Compartir producto"
                                    title="Compartir producto"
                                >
                                    <Share2 size={22} />
                                </button>
                                <button
                                    onClick={(e) => { e.stopPropagation(); handleInstagram(); }}
                                    className="transition-colors flex-shrink-0 text-[var(--color-text)]/50 hover:text-[var(--color-text)] disabled:opacity-40"
                                    aria-label="Compartir en Instagram"
                                    title="Compartir en Instagram (arma la imagen para historia y copia el link)"
                                    disabled={igStatus === 'Preparando imagen…'}
                                >
                                    <Instagram size={22} />
                                </button>
                                <button
                                    onClick={(e) => { e.stopPropagation(); if (onToggleFavorite) onToggleFavorite(product.id); }}
                                    className={`transition-colors flex-shrink-0 ${isFavorite ? 'text-red-500' : 'text-[var(--color-text)]/20 hover:text-red-500'}`}
                                    aria-label="Agregar a favoritos"
                                    title="Agregar a favoritos"
                                >
                                    <Heart size={24} className={isFavorite ? 'fill-red-500 text-red-500' : ''} />
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 mb-2">
                            {getProductPricing(product, transferDiscount).isOnSale && (
                                <div className="flex items-center gap-2">
                                    <span className="text-base font-medium text-[var(--color-text-muted)] line-through tracking-tighter">
                                        ${product.compareAtPrice!.toLocaleString()}
                                    </span>
                                    <span className="text-sm font-black bg-red-600 text-white px-3 py-1 tracking-tighter uppercase">
                                        -{getProductPricing(product, transferDiscount).saleDiscountPct}% OFF
                                    </span>
                                </div>
                            )}
                             <div className="flex items-center gap-3">
                                <span className="text-lg md:text-xl font-black text-[var(--color-text)] tracking-tighter">
                                    ${getProductPricing(product, transferDiscount).creditPrice.toLocaleString()}
                                </span>
                                <span className="text-[10px] font-black tracking-widest text-[var(--color-text-muted)] uppercase mt-auto pb-1">Crédito / Débito</span>
                            </div>
                        </div>

                        {(() => {
                            const { isOnSale, creditPrice, transferPrice, discountPct } = getProductPricing(product, transferDiscount);
                            const saved = creditPrice - transferPrice;

                            return (
                                <div className="bg-black/[0.03] p-4 md:p-6 -mx-4 md:-mx-8 my-6 border-y border-black/5 relative overflow-hidden group">
                                    {/* Accent line */}
                                    <div className="absolute top-0 left-0 w-1 h-full bg-black scale-y-0 group-hover:scale-y-100 transition-transform duration-500 origin-top"></div>
                                    
                                    <div className="flex items-center justify-between relative z-10">
                                        <div>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-[9px] font-black tracking-[0.2em] text-[#666] uppercase">PRECIO TRANSFERENCIA</span>
                                                <span className="flex h-1.5 w-1.5 rounded-full bg-black animate-pulse"></span>
                                            </div>
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-2xl md:text-3xl font-black text-black tracking-tighter">
                                                    ${transferPrice.toLocaleString()}
                                                </span>
                                                {isOnSale && (
                                                    <span className="text-sm font-medium text-[#999] line-through tracking-tighter">
                                                        ${Math.round(product.compareAtPrice! * (1 - transferDiscount / 100)).toLocaleString()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-black bg-red-600 text-white px-3 py-1 tracking-tighter uppercase mb-1">-{discountPct}% OFF</span>
                                            </div>
                                            {saved > 0 && (
                                                <span className="text-[9px] font-bold text-black tracking-widest uppercase">
                                                    AHORRÁS ${saved.toLocaleString()}
                                                </span>
                                            )}
                                            <span className="text-[8px] font-bold text-[#999] uppercase tracking-[0.1em] mt-1">O EFECTIVO EN SUCURSAL</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}

                        {(() => {
                            const { creditPrice, transferPrice } = getProductPricing(product, transferDiscount);
                            const bankDetailsStr = [
                                `🏦 *Consulta por Transferencia — Multibrand*`,
                                ``,
                                `¡Hola! Me gustaría comprar: *${product.name}*`,
                                selectedSize ? `📏 Talle: ${selectedSize}` : ``,
                                selectedColor ? `🎨 Color: ${selectedColor}` : ``,
                                ``,
                                `💳 Precio Lista: $${creditPrice.toLocaleString()}`,
                                `💰 *Precio Transferencia (-${transferDiscount}%): $${transferPrice.toLocaleString()}*`,
                                ``,
                                `-------------------------------`,
                                `*📋 Datos bancarios:*`,
                                `🏦 *Banco:* ${settings.bank_name || 'Banco Galicia'}`,
                                `👤 *Titular:* ${settings.bank_holder || 'YOLANDA TERUZ'}`,
                                `🔢 *CBU:* ${settings.bank_cbu || '0070233320000006212542'}`,
                                settings.bank_alias ? `📲 *Alias:* ${settings.bank_alias}` : ``,
                                ``,
                                `⚠️ *Por favor, primero confirmame si mi talle está en stock. Una vez que confirmes, hago la transferencia y les mando el comprobante. ¡Gracias!*`
                            ].filter(Boolean).join('\n');

                            const whatsappNumber = settings.whatsapp_number || '5493412175258';

                            return (
                                <a
                                    href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(bankDetailsStr)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-3 mb-8 px-6 py-4 bg-emerald-500/10 border border-emerald-500/30 rounded-none hover:bg-emerald-500/20 transition-all group w-full justify-center"
                                >
                                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                                    <span className="text-[10px] font-black tracking-widest text-[#10b981] uppercase">Recibir datos de transferencia por WhatsApp</span>
                                </a>
                            );
                        })()}

                        <div className="h-px bg-white/5 w-full mb-4" />

                        {/* Stock status */}
                        {isOutOfStock && (
                            <div className="mb-6 p-4 bg-red-600/20 border border-red-600/40 rounded-none text-center">
                                <span className="text-red-500 text-xs font-black tracking-[0.3em] uppercase">
                                    ARTÍCULO AGOTADO
                                </span>
                            </div>
                        )}

                        {/* Otros colores del artículo */}
                        {colorSiblings.length > 0 && (
                            <div className="mb-6">
                                <span className="text-[10px] font-black tracking-[0.3em] text-[var(--color-text-muted)] uppercase block mb-3">
                                    DISPONIBLE EN {colorSiblings.length} COLORES:
                                </span>
                                <div className="flex flex-wrap gap-2">
                                    {colorSiblings.map(sibling => {
                                        const isCurrent = sibling.sku === product.sku;
                                        return (
                                            <button
                                                key={sibling.sku}
                                                type="button"
                                                onClick={() => !isCurrent && onSelectSku?.(sibling.sku)}
                                                disabled={isCurrent || !onSelectSku}
                                                title={sibling.inStock ? sibling.color : `${sibling.color} (agotado)`}
                                                className={`flex flex-col items-center w-16 text-center transition-all ${isCurrent ? '' : 'hover:opacity-80'}`}
                                            >
                                                <div className={`w-16 h-20 bg-white overflow-hidden border-2 ${isCurrent ? 'border-[var(--color-text)]' : 'border-[var(--color-border)]'} ${sibling.inStock ? '' : 'opacity-40'}`}>
                                                    {sibling.image && (
                                                        <img src={sibling.image} alt={sibling.color} loading="lazy" className="w-full h-full object-contain" />
                                                    )}
                                                </div>
                                                <span className={`mt-1 text-[9px] uppercase tracking-wider leading-tight ${isCurrent ? 'font-black text-[var(--color-text)]' : 'font-semibold text-[var(--color-text-muted)]'}`}>
                                                    {sibling.color}
                                                </span>
                                                {!sibling.inStock && (
                                                    <span className="text-[8px] font-black tracking-wider uppercase text-red-600 leading-tight">Agotado</span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                         {/* Color Display - Show name only as requested */}
                        {selectedColor && (
                            <div className="mb-6 flex items-center gap-3">
                                <span className="text-[10px] font-black tracking-[0.3em] text-[var(--color-text-muted)] uppercase">COLOR SELECCIONADO:</span>
                                <span className="text-[#DCDCDC] text-xs font-black uppercase tracking-[0.2em] bg-[var(--color-background-alt)] px-3 py-1.5 rounded-none border border-[var(--color-border)]">
                                    {selectedColor}
                                </span>
                            </div>
                        )}

                        {/* Color Selection - Hidden as per request, auto-selected in useEffect */}
                        {/* Size Selection */}
                        {sizes.length > 0 && (
                            <div className="mb-8">
                                <label className="text-[11px] font-black tracking-[0.2em] text-[var(--color-text-muted)] uppercase block mb-4">
                                    SELECCIONAR MI TALLE:
                                </label>
                                <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                                    {sizes.map((size, idx) => (
                                        <button
                                            key={idx}
                                            onClick={() => setSelectedSize(String(size))}
                                            className={`h-14 flex items-center justify-center rounded-none border-2 text-[14px] font-black tracking-widest transition-all duration-300 ${selectedSize === String(size) ? 'bg-[#DCDCDC] text-white border-[#DCDCDC] scale-105' : 'bg-[var(--color-background-alt)] text-[var(--color-text)] border-[var(--color-border)] hover:border-[#DCDCDC] hover:text-[#DCDCDC]'}`}
                                        >
                                            {size}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}


                        <div className="mb-6">
                            <h4 className="text-[8px] font-black tracking-widest text-[var(--color-text-muted)] uppercase mb-2">Descripción</h4>
                            <p className="text-[var(--color-text-muted)] text-[11px] leading-relaxed tracking-wide font-medium whitespace-pre-line break-words">
                                {product.description || 'Este exclusivo artículo de Multibrand combina diseño premium con materiales de alta calidad.'}
                            </p>
                        </div>
                    </div>

                     <div className="pt-6 border-t border-black/5 bg-[var(--color-background)] md:sticky md:bottom-0 mt-auto">
                        {addError && (
                            <p className="mb-3 text-center text-[10px] font-black tracking-widest uppercase text-red-600">
                                {addError}
                            </p>
                        )}
                        <button
                            onClick={handleAddToCart}
                            disabled={added || checkingStock || isOutOfStock || (sizes.length > 0 && !selectedSize)}
                            className={`w-full py-5 rounded-none flex items-center justify-center gap-3 font-black tracking-[0.3em] text-[11px] uppercase transition-all duration-500 ${isOutOfStock
                                ? 'bg-zinc-100 text-zinc-400 cursor-not-allowed'
                                : added
                                    ? 'bg-black text-white'
                                    : (sizes.length > 0 && !selectedSize)
                                        ? 'bg-white text-black border-2 border-black hover:bg-black hover:text-white'
                                        : 'bg-black text-white hover:bg-white hover:text-black border-2 border-black active:scale-[0.98] shadow-[0_20px_40px_rgba(0,0,0,0.1)]'
                                }`}
                        >
                            {isOutOfStock ? (
                                'AGOTADO'
                            ) : added ? (
                                <><Check size={18} /> ¡AGREGADO!</>
                            ) : checkingStock ? (
                                'VERIFICANDO STOCK...'
                            ) : (sizes.length > 0 && !selectedSize) ? (
                                'SELECCIONAR TALLE'
                            ) : (
                                <><ShoppingBag size={18} /> AÑADIR AL CARRITO</>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProductDetail;
