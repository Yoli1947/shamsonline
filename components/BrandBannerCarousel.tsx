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
    const [current, setCurrent] = useState(0);

    useEffect(() => {
        let alive = true;
        loadSlides().then(all => { if (alive) { setSlides((all[brand.toUpperCase()] || []).filter(Boolean)); setCurrent(0); } });
        return () => { alive = false; };
    }, [brand]);

    useEffect(() => {
        if (!slides || slides.length < 2) return;
        const t = setInterval(() => setCurrent(c => (c + 1) % slides.length), 5000);
        return () => clearInterval(t);
    }, [slides]);

    if (!slides || slides.length === 0) return <>{fallback}</>;

    return (
        <div className="relative w-full overflow-hidden bg-[#f5f5f5]">
            {/* La primera imagen marca el alto; las demás se superponen y se funden. */}
            {/* Tope de alto para que una foto vertical no ocupe toda la pantalla. */}
            <img src={slides[0]} alt={brand} className="w-full h-auto max-h-[45vh] md:max-h-[60vh] object-cover block invisible" />
            {/* Cada imagen se ve completa (sin recortar); si no llena el ancho, los
                costados se cubren con la misma foto desenfocada. */}
            {slides.map((url, i) => (
                <div
                    key={url + i}
                    className={`absolute inset-0 overflow-hidden transition-opacity duration-1000 ${i === current ? 'opacity-100' : 'opacity-0'}`}
                >
                    <img src={url} alt="" aria-hidden="true" loading={i === 0 ? 'eager' : 'lazy'} className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60" />
                    <img src={url} alt={`${brand} ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} className="relative w-full h-full object-contain" />
                </div>
            ))}
            {slides.length > 1 && (
                <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-2">
                    {slides.map((_, i) => (
                        <button
                            key={i}
                            type="button"
                            aria-label={`Imagen ${i + 1}`}
                            onClick={() => setCurrent(i)}
                            className={`h-1.5 transition-all ${i === current ? 'w-6 bg-white' : 'w-3 bg-white/50'}`}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
