import React, { useState, useEffect, useRef } from 'react';
import { Save, CheckCircle2, Loader, Upload, Trash2, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { getSiteSetting, updateSiteSetting, uploadImage } from '../../lib/admin';

// Banner (carrusel) de la página de cada marca. Las imágenes se suben al
// storage y la lista se guarda en site_settings 'brand_banner_slides' como
// { HUNTER: [url, ...], PERRAMUS: [...], NAUTICA: [...] }.
export const BRAND_BANNER_SETTING = 'brand_banner_slides';
const BRANDS = ['HUNTER', 'PERRAMUS', 'NAUTICA'];

// Las fotos de celular pesan 1-2 MB y hacen lento el banner: antes de subirlas
// se achican (lado mayor 1600 px) y se pasan a WebP, que pesa ~10 veces menos
// sin que se note en pantalla.
export async function compressBannerImage(file, maxSide = 1600, quality = 0.82) {
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', quality));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
    } catch {
        return file; // formato que el navegador no puede leer: se sube tal cual
    }
}

// Vista previa de la imagen entera (sin recortar) con aviso si no es horizontal.
function BannerPreview({ url, alt }) {
    const [ratio, setRatio] = useState(null);
    return (
        <div>
            <div className="bg-[#f5f5f5] flex items-center justify-center">
                <img
                    src={url}
                    alt={alt}
                    className="w-full h-auto max-h-64 object-contain"
                    onLoad={e => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
                />
            </div>
            {ratio !== null && (
                <p className="text-[11px] text-[var(--color-text-muted)] px-2 pt-1.5">
                    {ratio < 0.9 ? 'Vertical' : ratio > 1.1 ? 'Horizontal' : 'Cuadrada'}
                </p>
            )}
        </div>
    );
}

export default function BrandBanners() {
    const [slides, setSlides] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState('');
    const [saved, setSaved] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [error, setError] = useState('');
    const inputs = useRef({});

    useEffect(() => {
        getSiteSetting(BRAND_BANNER_SETTING)
            .then(value => {
                let parsed = {};
                try { parsed = value ? JSON.parse(value) : {}; } catch (_) { /* valor inválido */ }
                setSlides(parsed && typeof parsed === 'object' ? parsed : {});
            })
            .finally(() => setLoading(false));
    }, []);

    const change = (brand, list) => {
        setSlides(prev => ({ ...prev, [brand]: list }));
        setHasChanges(true);
        setSaved(false);
    };

    const handleUpload = async (brand, files) => {
        if (!files?.length) return;
        setUploading(brand);
        setError('');
        try {
            const urls = [];
            for (const file of files) urls.push(await uploadImage(await compressBannerImage(file), 'products', '31536000'));
            change(brand, [...(slides[brand] || []), ...urls]);
        } catch (e) {
            setError('No se pudo subir la imagen: ' + e.message);
        } finally {
            setUploading('');
            if (inputs.current[brand]) inputs.current[brand].value = '';
        }
    };

    const move = (brand, idx, dir) => {
        const list = [...(slides[brand] || [])];
        const to = idx + dir;
        if (to < 0 || to >= list.length) return;
        [list[idx], list[to]] = [list[to], list[idx]];
        change(brand, list);
    };

    const remove = (brand, idx) => {
        if (!window.confirm('¿Sacar esta imagen del banner?')) return;
        change(brand, (slides[brand] || []).filter((_, i) => i !== idx));
    };

    const handleSave = async () => {
        setSaving(true);
        setError('');
        try {
            await updateSiteSetting(BRAND_BANNER_SETTING, JSON.stringify(slides), 'Banners de las páginas de marca');
            setHasChanges(false);
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        } catch (e) {
            setError('No se pudo guardar: ' + e.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="p-6 max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-2xl font-bold text-[var(--color-text)]">Banners de Marcas</h1>
                    <p className="text-[var(--color-text-muted)] text-sm mt-1">
                        Las imágenes que van arriba de todo en la página de cada marca, todas en una sola fila y en este orden,
                        completas y a la misma altura (en celular la fila se desliza de costado). Quedan más prolijas si todas tienen
                        la misma forma (por ejemplo, todas verticales). Si una marca no tiene imágenes, se ve como antes.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {saved && (
                        <span className="flex items-center gap-1.5 text-emerald-600 text-sm font-medium">
                            <CheckCircle2 size={16} /> Guardado
                        </span>
                    )}
                    <button
                        onClick={handleSave}
                        disabled={saving || !hasChanges}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${hasChanges ? 'bg-black text-white' : 'bg-white text-[var(--color-text-muted)] cursor-not-allowed border border-[var(--color-border)]'}`}
                    >
                        {saving ? <Loader size={16} className="animate-spin" /> : <Save size={16} />}
                        Guardar
                    </button>
                </div>
            </div>

            {error && <p className="text-sm text-red-600 mb-4">{error}</p>}
            {hasChanges && <p className="text-xs text-amber-700 mb-4">Tenés cambios sin guardar: tocá "Guardar" para que se vean en la tienda.</p>}

            {loading ? (
                <div className="flex items-center justify-center py-24"><Loader size={32} className="animate-spin" /></div>
            ) : (
                <div className="space-y-10">
                    {BRANDS.map(brand => {
                        const list = slides[brand] || [];
                        return (
                            <div key={brand}>
                                <div className="flex items-center justify-between mb-4">
                                    <div>
                                        <h2 className="text-[var(--color-text)] font-black text-sm uppercase tracking-widest">{brand}</h2>
                                        <p className="text-[var(--color-text-muted)] text-xs">
                                            {list.length ? `${list.length} imagen${list.length !== 1 ? 'es' : ''}` : 'Sin imágenes: se ve el banner de siempre'}
                                        </p>
                                    </div>
                                    <label className="flex items-center gap-2 px-4 py-2 border border-black text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-black hover:text-white transition-colors">
                                        {uploading === brand ? <Loader size={14} className="animate-spin" /> : <Upload size={14} />}
                                        Subir imágenes
                                        <input
                                            ref={el => { inputs.current[brand] = el; }}
                                            type="file"
                                            accept="image/*"
                                            multiple
                                            className="hidden"
                                            disabled={!!uploading}
                                            onChange={e => handleUpload(brand, [...e.target.files])}
                                        />
                                    </label>
                                </div>

                                {list.length === 0 ? (
                                    <div className="border border-dashed border-[var(--color-border)] p-8 text-center text-sm text-[var(--color-text-muted)]">
                                        <ImageIcon size={28} className="mx-auto mb-2 opacity-30" />
                                        Todavía no hay imágenes para {brand}.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {list.map((url, idx) => (
                                            <div key={url + idx} className="border border-[var(--color-border)] bg-white">
                                                <BannerPreview url={url} alt={`${brand} ${idx + 1}`} />
                                                <div className="flex items-center justify-between px-2 py-1.5">
                                                    <span className="text-xs font-bold">#{idx + 1}</span>
                                                    <div className="flex items-center gap-1">
                                                        <button onClick={() => move(brand, idx, -1)} disabled={idx === 0} title="Mover antes" className="p-1.5 disabled:opacity-20"><ChevronLeft size={16} /></button>
                                                        <button onClick={() => move(brand, idx, 1)} disabled={idx === list.length - 1} title="Mover después" className="p-1.5 disabled:opacity-20"><ChevronRight size={16} /></button>
                                                        <button onClick={() => remove(brand, idx)} title="Sacar" className="p-1.5 text-red-600"><Trash2 size={16} /></button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <div className="mt-6 border-b border-[var(--color-border)]" />
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
