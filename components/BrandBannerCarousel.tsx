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

    useEffect(() => {
        let alive = true;
        loadSlides().then(all => { if (alive) setSlides((all[brand.toUpperCase()] || []).filter(Boolean)); });
        return () => { alive = false; };
    }, [brand]);

    if (!slides || slides.length === 0) return <>{fallback}</>;

    const total = slides.reduce((s, url) => s + (ratios[url] || 1), 0);
    const onLoad = (url: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
        const img = e.currentTarget;
        if (img.naturalHeight) setRatios(prev => ({ ...prev, [url]: img.naturalWidth / img.naturalHeight }));
    };

    // Todas las imágenes en una sola fila, completas y a la misma altura.
    // Compu: entre todas llenan el ancho (con tope de alto, centradas).
    // Celular: fila de altura fija que se desliza de costado.
    return (
        <div className="w-full">
            <div className="hidden md:flex justify-center gap-1">
                {slides.map((url, i) => {
                    const ratio = ratios[url] || 1;
                    return (
                        <img
                            key={url + i}
                            src={url}
                            alt={brand}
                            onLoad={onLoad(url)}
                            className="block min-w-0 h-auto object-cover"
                            style={{ width: `calc(${(ratio / total) * 100}% - ${((slides.length - 1) * 4 * ratio) / total}px)`, maxWidth: `calc(40vh * ${ratio})`, aspectRatio: String(ratio) }}
                        />
                    );
                })}
            </div>
            <div className="md:hidden flex gap-1 overflow-x-auto snap-x snap-mandatory [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
                {slides.map((url, i) => (
                    <img
                        key={url + i}
                        src={url}
                        alt={brand}
                        onLoad={onLoad(url)}
                        className="block h-56 w-auto shrink-0 snap-start object-cover"
                        style={{ aspectRatio: String(ratios[url] || 1) }}
                    />
                ))}
            </div>
        </div>
    );
}
