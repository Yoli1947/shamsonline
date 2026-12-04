import React, { useState, useEffect, useMemo } from 'react';
import { Search, X, Loader, Instagram as InstagramIcon, Check, ExternalLink, Download, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mapProductsToUI } from '../../lib/products';
import { buildInstagramImage } from '../../lib/instagramShare';

// Publicar productos en Instagram (feed, carrusel o historia) desde el admin.
// Las imágenes se arman en el navegador, se suben al storage (Instagram
// necesita una URL pública) y la función instagram-publish las publica.

const SITE = 'multibrandrosario.com';
const TYPES = [
    { id: 'post', label: 'Publicación', hint: 'Una imagen 4:5 con la foto, marca, nombre y la web.' },
    { id: 'carousel', label: 'Carrusel', hint: 'La primera con marca, nombre y la web; las demás, solo la foto (2 a 10).' },
    { id: 'story', label: 'Historia', hint: 'Imagen vertical. Instagram no deja agregar el sticker de enlace por la API: si lo querés, publicala desde el celular con el botón de la ficha del producto.' },
];
const BRAND_TAGS = {
    PERRAMUS: '#perramus #perramusrosario #pilotos #trench',
    HUNTER: '#hunter #hunterboots #botasdelluvia',
    NAUTICA: '#nautica #nauticaargentina',
};
// Los mismos locales que components/StoreLocationsModal.tsx (si cambia uno, cambiar los dos).
const STORES = [
    'Perramus · Hunter: Córdoba 1543 (Plaza Pringles)',
    'Perramus · Hunter · Nautica: Córdoba 1646',
    'Perramus · Hunter: Shopping del Siglo, Pte. Roca 844, Local 110',
    'Perramus · Hunter · Nautica: Fisherton Plaza, Alberto J. Paz 1065 bis',
    'Monacle Tienda Hunter: Pte. Roca 871',
];

async function fetchProducts() {
    const rows = [];
    for (let from = 0; ; from += 500) {
        const { data, error } = await supabase
            .from('products')
            .select('*, brand:brands(name), category:categories(name), images:product_images(url, is_primary, sort_order, alt_text), variants:product_variants(stock, has_defect)')
            .eq('is_published', true)
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .range(from, from + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) break;
    }
    return mapProductsToUI(rows);
}

async function callPublishFn(body) {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/instagram-publish`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session?.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `Error ${res.status}`);
    return data;
}

export default function InstagramAdmin() {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState(null);
    const [type, setType] = useState('post');
    const [photos, setPhotos] = useState([]);
    const [caption, setCaption] = useState('');
    const [previews, setPreviews] = useState([]);
    const [building, setBuilding] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [connection, setConnection] = useState(null);

    useEffect(() => {
        fetchProducts().then(setProducts).catch(e => setError(e.message)).finally(() => setLoading(false));
        callPublishFn({ action: 'status' })
            .then(setConnection)
            .catch(e => setConnection({ configured: false, error: e.message }));
    }, []);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const withStock = products.filter(p => (p.variants || []).some(v => !v.has_defect && Number(v.stock) > 0));
        const list = q
            ? withStock.filter(p => p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
            : withStock;
        return list.slice(0, 60);
    }, [products, search]);

    const selectProduct = p => {
        setSelected(p);
        setPhotos([p.images[0] || p.image]);
        setResult(null);
        setError('');
        const tags = BRAND_TAGS[p.brand.toUpperCase()] || `#${p.brand.toLowerCase().replace(/\s+/g, '')}`;
        // Sin precio: se manda a la web y a los locales.
        setCaption([
            `${p.name} · ${p.brand}`,
            '',
            `🛍️ Comprala online en ${SITE}/producto/${p.sku || ''}`,
            '',
            '📍 Nuestros locales en Rosario:',
            ...STORES.map(s => `• ${s}`),
            '',
            `${tags} #rosario #multibrandrosario`,
        ].join('\n'));
    };

    // Fotos para el formato elegido: publicación/historia usan una, carrusel varias.
    const togglePhoto = url => {
        if (type !== 'carousel') { setPhotos([url]); return; }
        setPhotos(prev => prev.includes(url) ? prev.filter(u => u !== url) : prev.length >= 10 ? prev : [...prev, url]);
    };
    useEffect(() => {
        if (type !== 'carousel') setPhotos(prev => prev.slice(0, 1));
        else if (selected && photos.length < 2) setPhotos(selected.images.slice(0, Math.min(4, selected.images.length)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [type]);

    // Arma las imágenes finales cada vez que cambia el producto, el formato o las fotos.
    useEffect(() => {
        if (!selected || photos.length === 0) { setPreviews([]); return; }
        let cancelled = false;
        setBuilding(true);
        (async () => {
            try {
                const blobs = await Promise.all(photos.map((url, i) => buildInstagramImage({
                    format: type === 'story' ? 'story' : (type === 'carousel' && i > 0 ? 'photo' : 'post'),
                    imageUrl: url,
                    brand: selected.brand,
                    name: selected.name,
                    // Sin precio en la imagen (queda en el texto de la publicación).
                    site: SITE,
                })));
                if (!cancelled) setPreviews(prev => {
                    prev.forEach(p => URL.revokeObjectURL(p.url));
                    return blobs.map(blob => ({ blob, url: URL.createObjectURL(blob) }));
                });
            } catch (e) {
                if (!cancelled) setError('No se pudo armar la imagen: ' + e.message);
            } finally {
                if (!cancelled) setBuilding(false);
            }
        })();
        return () => { cancelled = true; };
    }, [selected, photos, type]);

    const publish = async () => {
        if (!previews.length) return;
        if (type === 'carousel' && previews.length < 2) { setError('Elegí al menos 2 fotos para el carrusel'); return; }
        const what = TYPES.find(t => t.id === type).label.toLowerCase();
        if (!window.confirm(`¿Publicar esta ${what} en Instagram${connection?.username ? ` (@${connection.username})` : ''}?`)) return;
        setPublishing(true);
        setError('');
        setResult(null);
        try {
            const urls = [];
            for (const p of previews) {
                const path = `instagram/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
                const { error: upErr } = await supabase.storage.from('products').upload(path, p.blob, { contentType: 'image/jpeg' });
                if (upErr) throw upErr;
                urls.push(supabase.storage.from('products').getPublicUrl(path).data.publicUrl);
            }
            const res = await callPublishFn({ action: 'publish', type, image_urls: urls, caption });
            setResult(res);
        } catch (e) {
            setError(e.message);
        } finally {
            setPublishing(false);
        }
    };

    const notConnected = connection && !connection.configured;

    return (
        <div className="p-6 max-w-7xl mx-auto">
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-[var(--color-text)] flex items-center gap-2"><InstagramIcon size={22} /> Instagram</h1>
                <p className="text-[var(--color-text-muted)] text-sm mt-1">
                    Elegí un producto, el formato y las fotos, y publicalo en Instagram.
                </p>
                <p className="text-xs mt-2">
                    {!connection && <span className="text-[var(--color-text-muted)]">Verificando conexión…</span>}
                    {connection?.configured && connection.username && <span className="text-green-700">Conectado como @{connection.username}</span>}
                    {connection?.configured && !connection.username && <span className="text-red-600">Instagram conectado pero con error: {connection.error}</span>}
                    {notConnected && <span className="text-amber-700">Instagram todavía no está conectado: podés armar y descargar las imágenes, pero para publicar falta conectar la cuenta.</span>}
                </p>
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6">
                {/* Productos */}
                <div>
                    <div className="relative mb-3">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
                        <input
                            type="text"
                            placeholder="Buscar por nombre, marca o código..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="w-full bg-white border border-[var(--color-border)] rounded-xl py-2.5 pl-9 pr-9 text-sm focus:outline-none focus:border-black"
                        />
                        {search && (
                            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"><X size={14} /></button>
                        )}
                    </div>
                    {loading ? (
                        <div className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]"><Loader size={16} className="animate-spin" /> Cargando productos…</div>
                    ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[70vh] overflow-y-auto pr-1">
                            {filtered.map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => selectProduct(p)}
                                    className={`text-left border ${selected?.id === p.id ? 'border-black ring-2 ring-black' : 'border-[var(--color-border)]'} bg-white`}
                                >
                                    <img src={p.image} alt="" className="w-full aspect-[2/3] object-cover" loading="lazy" />
                                    <div className="p-1.5">
                                        <div className="text-[9px] uppercase tracking-wider text-[var(--color-text-muted)]">{p.brand}</div>
                                        <div className="text-[11px] font-semibold leading-tight line-clamp-2">{p.name}</div>
                                    </div>
                                </button>
                            ))}
                            {filtered.length === 0 && <p className="col-span-full text-sm text-[var(--color-text-muted)]">No hay productos con stock que coincidan.</p>}
                        </div>
                    )}
                </div>

                {/* Armado */}
                <div>
                    {!selected ? (
                        <div className="border border-dashed border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-text-muted)]">
                            Elegí un producto de la lista.
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex gap-2">
                                {TYPES.map(t => (
                                    <button
                                        key={t.id}
                                        onClick={() => setType(t.id)}
                                        className={`px-4 py-2 text-sm font-semibold border ${type === t.id ? 'bg-black text-white border-black' : 'bg-white border-[var(--color-border)]'}`}
                                    >{t.label}</button>
                                ))}
                            </div>
                            <p className="text-xs text-[var(--color-text-muted)]">{TYPES.find(t => t.id === type).hint}</p>

                            <div>
                                <div className="text-xs font-bold uppercase tracking-wide mb-2">
                                    Fotos {type === 'carousel' ? `(${photos.length} elegidas, en el orden en que las tocás)` : ''}
                                </div>
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                    {selected.images.map(url => {
                                        const idx = photos.indexOf(url);
                                        return (
                                            <button key={url} onClick={() => togglePhoto(url)} className={`relative flex-shrink-0 border-2 ${idx >= 0 ? 'border-black' : 'border-transparent opacity-60'}`}>
                                                <img src={url} alt="" className="w-16 h-24 object-cover" />
                                                {idx >= 0 && type === 'carousel' && (
                                                    <span className="absolute top-1 left-1 bg-black text-white text-[10px] w-5 h-5 flex items-center justify-center">{idx + 1}</span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <div className="text-xs font-bold uppercase tracking-wide mb-2 flex items-center gap-2">
                                    Vista previa {building && <Loader size={12} className="animate-spin" />}
                                </div>
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                    {previews.map((p, i) => (
                                        <a key={p.url} href={p.url} download={`${selected.sku || 'producto'}-${type}-${i + 1}.jpg`} title="Descargar" className="relative flex-shrink-0 group">
                                            <img src={p.url} alt="" className={`${type === 'story' ? 'h-80' : 'h-64'} w-auto border border-[var(--color-border)]`} />
                                            <span className="absolute bottom-2 right-2 bg-white/90 p-1 opacity-0 group-hover:opacity-100"><Download size={14} /></span>
                                        </a>
                                    ))}
                                </div>
                            </div>

                            {type !== 'story' && (
                                <div>
                                    <div className="text-xs font-bold uppercase tracking-wide mb-2">Texto de la publicación</div>
                                    <textarea
                                        value={caption}
                                        onChange={e => setCaption(e.target.value)}
                                        rows={14}
                                        maxLength={2200}
                                        className="w-full bg-white border border-[var(--color-border)] p-3 text-sm focus:outline-none focus:border-black"
                                    />
                                    <p className="text-[11px] text-[var(--color-text-muted)]">En Instagram los links del texto no se pueden tocar; sirven para que la gente sepa dónde buscar.</p>
                                </div>
                            )}

                            {error && <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertCircle size={14} /> {error}</p>}
                            {result && (
                                <p className="text-sm text-green-700 flex items-center gap-1.5">
                                    <Check size={14} /> ¡Publicado!
                                    {result.permalink && <a href={result.permalink} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1">Ver en Instagram <ExternalLink size={12} /></a>}
                                </p>
                            )}

                            <button
                                onClick={publish}
                                disabled={publishing || building || !previews.length || notConnected}
                                className="w-full py-3 bg-black text-white font-bold text-sm tracking-wide disabled:opacity-40 flex items-center justify-center gap-2"
                            >
                                {publishing ? <><Loader size={16} className="animate-spin" /> Publicando…</> : <><InstagramIcon size={16} /> Publicar en Instagram</>}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
