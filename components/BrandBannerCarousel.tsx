import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Banner de la página de una marca: las imágenes que se cargan en el admin
// (Banners Marcas) pasan solas, una cada 5 segundos. Mientras carga o si la
// marca no tiene imágenes, muestra `fallback` (el banner de siempre).

let cache: Record<string, string[]> | null = null;
let pending: Promise<Record<string, string[]>> | null = null;

function loadSlides() {
    if (cache) return Promise.resolve(cache);
    if (!pending) {
        pending = (async () => {
            const { data } = await supabase.from('site_settings').select('value').eq('key', 'brand_banner_slides').maybeSingle();
            let parsed: Record<string, string[]> = {};
            try { parsed = data?.value ? JSON.parse(data.value) : {}; } catch { /* valor inválido */ }
            cache = parsed && typeof parsed === 'object' ? parsed : {};
            return cache;
        })().catch(() => ({}));
    }
    return pending;
}

export default function BrandBannerCarousel({ brand, fallback }: { brand: string; fallback: React.ReactNode }) {
    const [slides, setSlides] = useState<string[] | null>(cache ? (cache[brand.toUpperCase()] || []) : null);
    // Proporción (ancho / alto) de cada imagen, para que todas queden a la misma
    // altura sin recortarse.
    const [ratios, setRatios] = useState<Record<string, number>>({});
    const [perRow, setPerRow] = useState(() => (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches ? 4 : 2));

    useEffect(() => {
        let alive = true;
        loadSlides().then(all => { if (alive) setSlides((all[brand.toUpperCase()] || []).filter(Boolean)); });
        return () => { alive = false; };
    }, [brand]);

    useEffect(() => {
        const mq = window.matchMedia?.('(min-width: 768px)');
        if (!mq) return;
        const update = () => setPerRow(mq.matches ? 4 : 2);
        mq.addEventListener?.('change', update);
        return () => mq.removeEventListener?.('change', update);
    }, []);

    if (!slides || slides.length === 0) return <>{fallback}</>;

    // Filas parejas: 5 imágenes en compu quedan 3 + 2 (no 4 + 1).
    const rowCount = Math.ceil(slides.length / perRow);
    const rows: string[][] = [];
    for (let r = 0, start = 0; r < rowCount; r++) {
        const size = Math.ceil((slides.length - start) / (rowCount - r));
        rows.push(slides.slice(start, start + size));
        start += size;
    }

    // Las imágenes van una al lado de la otra, completas y a la misma altura,
    // llenando el ancho (hasta 4 por fila en compu, 2 en celular). Si una fila
    // quedaría muy alta (por ejemplo, una sola foto vertical), se achica y se centra.
    return (
        <div className="w-full flex flex-col gap-1">
            {rows.map((row, r) => {
                const total = row.reduce((s, url) => s + (ratios[url] || 1), 0);
                return (
                    <div key={r} className="flex justify-center gap-1">
                        {row.map((url, i) => {
                            const ratio = ratios[url] || 1;
                            return (
                                <img
                                    key={url + i}
                                    src={url}
                                    alt={brand}
                                    onLoad={e => {
                                        const img = e.currentTarget;
                                        if (img.naturalHeight) setRatios(prev => ({ ...prev, [url]: img.naturalWidth / img.naturalHeight }));
                                    }}
                                    className="block min-w-0 h-auto object-cover"
                                    style={{ width: `calc(${(ratio / total) * 100}% - ${((row.length - 1) * 4 * ratio) / total}px)`, maxWidth: `calc(60vh * ${ratio})`, aspectRatio: String(ratio) }}
                                />
                            );
                        })}
                    </div>
                );
            })}
        </div>
    );
}
