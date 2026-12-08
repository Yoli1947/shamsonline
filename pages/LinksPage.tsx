import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { usePageSEO } from '../lib/seo';
import { BIO_LINKS_SETTING, BIO_STORES, BioLink, DEFAULT_BIO_LINKS, parseBioLinks } from '../lib/bioLinks';

// Página para el link de la biografía de Instagram: multibrandrosario.com/links
const BRAND_LOGOS: Record<string, string> = {
    HUNTER: '/banners/HUNTER MULTIBRAND.png',
    PERRAMUS: '/banners/PERRAMUS MULTIBRAND.png',
    NAUTICA: '/banners/NAUTICA MULTIBRAND (1).png',
};

const LinksPage: React.FC = () => {
    usePageSEO({
        title: 'Multibrand Rosario | Links',
        description: 'Hunter, Perramus y Nautica en Rosario. Comprá online o visitanos en nuestros locales.',
        path: '/links',
    });

    const [links, setLinks] = useState<BioLink[] | null>(null);

    useEffect(() => {
        supabase.from('site_settings').select('value').eq('key', BIO_LINKS_SETTING).maybeSingle()
            .then(({ data }) => setLinks(parseBioLinks(data?.value)), () => setLinks(DEFAULT_BIO_LINKS));
    }, []);

    const button = 'flex items-center justify-center w-full min-h-[56px] px-5 py-3 bg-white border-2 border-black text-black text-sm font-bold uppercase tracking-[0.15em] text-center hover:bg-black hover:text-white transition-colors';

    return (
        <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center px-5 py-10">
            <Link to="/" className="text-center mb-8">
                <span className="block w-6 h-[2px] bg-black mx-auto mb-3" />
                <h1 className="font-heading text-3xl font-black tracking-[0.15em] leading-tight">MULTIBRAND<br />STORE</h1>
                <p className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-[0.3em] mt-2"><MapPin size={12} /> ROSARIO</p>
            </Link>

            <div className="w-full max-w-md flex flex-col gap-3">
                {(links || []).map((l, i) => {
                    const brand = l.label.trim().toUpperCase();
                    const content = BRAND_LOGOS[brand]
                        ? <img src={BRAND_LOGOS[brand]} alt={l.label} className="h-11 w-auto object-contain" />
                        : l.label;
                    const cls = `${button} ${BRAND_LOGOS[brand] ? 'hover:bg-[#f0ebe3] hover:text-black' : ''}`;
                    return /^https?:\/\//i.test(l.url)
                        ? <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={cls}>{content}</a>
                        : <Link key={i} to={l.url} className={cls}>{content}</Link>;
                })}
            </div>

            <div className="w-full max-w-md mt-10 text-center">
                <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] mb-3"><MapPin size={14} /> Nuestros locales</p>
                <ul className="text-[13px] text-[#555] space-y-1.5">
                    {BIO_STORES.map(s => <li key={s}>{s}</li>)}
                </ul>
            </div>
        </div>
    );
};

export default LinksPage;
