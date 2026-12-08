import React, { useEffect, useState } from 'react';
import { Save, CheckCircle2, Loader, Plus, Trash2, ChevronUp, ChevronDown, ExternalLink, RotateCcw } from 'lucide-react';
import { getSiteSetting, updateSiteSetting } from '../../lib/admin';
import { BIO_LINKS_SETTING, DEFAULT_BIO_LINKS, parseBioLinks } from '../../lib/bioLinks';

// Botones de la página multibrandrosario.com/links (link de la bio de Instagram).
export default function BioLinks() {
    const [links, setLinks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        getSiteSetting(BIO_LINKS_SETTING)
            .then(value => setLinks(parseBioLinks(value)))
            .catch(() => setLinks(DEFAULT_BIO_LINKS))
            .finally(() => setLoading(false));
    }, []);

    const change = list => { setLinks(list); setHasChanges(true); setSaved(false); };
    const edit = (i, field, value) => change(links.map((l, j) => (j === i ? { ...l, [field]: value } : l)));
    const move = (i, dir) => {
        const to = i + dir;
        if (to < 0 || to >= links.length) return;
        const list = [...links];
        [list[i], list[to]] = [list[to], list[i]];
        change(list);
    };

    const handleSave = async () => {
        const clean = links.map(l => ({ label: l.label.trim(), url: l.url.trim() })).filter(l => l.label && l.url);
        if (!clean.length) { setError('Tiene que haber al menos un botón con texto y link.'); return; }
        setSaving(true);
        setError('');
        try {
            await updateSiteSetting(BIO_LINKS_SETTING, JSON.stringify(clean), 'Botones de la página /links (bio de Instagram)');
            setLinks(clean);
            setHasChanges(false);
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        } catch (e) {
            setError('No se pudo guardar: ' + e.message);
        } finally {
            setSaving(false);
        }
    };

    const input = 'w-full border border-[var(--color-border)] px-3 py-2 text-sm bg-white';

    return (
        <div className="p-6 max-w-4xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-2xl font-bold text-[var(--color-text)]">Link en Bio</h1>
                    <p className="text-[var(--color-text-muted)] text-sm mt-1">
                        Los botones de <a href="/links" target="_blank" rel="noopener noreferrer" className="underline font-semibold">multibrandrosario.com/links</a>,
                        el link que va en la biografía de Instagram. Si el texto es Hunter, Perramus o Nautica se muestra el logo.
                        Para un link de la tienda podés pegar la dirección completa o solo lo que va después de .com (por ejemplo /sale).
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {saved && <span className="flex items-center gap-1.5 text-emerald-600 text-sm font-medium"><CheckCircle2 size={16} /> Guardado</span>}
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
            {hasChanges && <p className="text-xs text-amber-700 mb-4">Tenés cambios sin guardar: tocá "Guardar" para que se vean en la página.</p>}

            {loading ? (
                <div className="flex items-center justify-center py-24"><Loader size={32} className="animate-spin" /></div>
            ) : (
                <div className="space-y-3">
                    {links.map((l, i) => (
                        <div key={i} className="flex flex-col md:flex-row gap-2 md:items-center border border-[var(--color-border)] bg-white p-3">
                            <span className="text-xs font-bold w-6">#{i + 1}</span>
                            <input className={input} value={l.label} onChange={e => edit(i, 'label', e.target.value)} placeholder="Texto del botón" />
                            <input className={input} value={l.url} onChange={e => edit(i, 'url', e.target.value)} placeholder="Link (ej. /sale o https://...)" />
                            <div className="flex items-center gap-1 shrink-0">
                                <a href={l.url} target="_blank" rel="noopener noreferrer" title="Probar link" className="p-1.5"><ExternalLink size={16} /></a>
                                <button onClick={() => move(i, -1)} disabled={i === 0} title="Subir" className="p-1.5 disabled:opacity-20"><ChevronUp size={16} /></button>
                                <button onClick={() => move(i, 1)} disabled={i === links.length - 1} title="Bajar" className="p-1.5 disabled:opacity-20"><ChevronDown size={16} /></button>
                                <button onClick={() => window.confirm('¿Sacar este botón?') && change(links.filter((_, j) => j !== i))} title="Sacar" className="p-1.5 text-red-600"><Trash2 size={16} /></button>
                            </div>
                        </div>
                    ))}
                    <div className="flex gap-3 pt-2">
                        <button onClick={() => change([...links, { label: '', url: '' }])} className="flex items-center gap-2 px-4 py-2 border border-black text-xs font-bold uppercase tracking-wider hover:bg-black hover:text-white transition-colors">
                            <Plus size={14} /> Agregar botón
                        </button>
                        <button onClick={() => window.confirm('¿Volver a los botones originales?') && change(DEFAULT_BIO_LINKS)} className="flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                            <RotateCcw size={14} /> Volver a los originales
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
