// Genera dist/sitemap.xml después del build con las páginas fijas, la página
// de cada marca y la ficha de cada producto publicado con stock, para que
// Google los encuentre. Si no puede leer la base, deja el sitemap fijo de
// public/ (que Vite ya copió a dist/) y no corta el build.
import { writeFileSync } from 'node:fs';
import { loadEnv } from 'vite';

const SITE_URL = 'https://multibrandrosario.com';
const STATIC_PAGES = [
    ['/', 'daily', '1.0'],
    ['/marcas', 'weekly', '0.8'],
    ['/sale', 'daily', '0.8'],
    ['/gift-cards', 'monthly', '0.6'],
    ['/como-comprar', 'monthly', '0.5'],
    ['/envios', 'monthly', '0.5'],
    ['/preguntas-frecuentes', 'monthly', '0.5'],
    ['/arrepentimiento', 'yearly', '0.3'],
    ['/politicas-de-privacidad', 'yearly', '0.3'],
];

const env = loadEnv('production', process.cwd(), 'VITE_');
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_ANON_KEY;

const xmlEscape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const entry = (path, changefreq, priority, lastmod) =>
    `  <url>\n    <loc>${xmlEscape(SITE_URL + path)}</loc>\n` +
    (lastmod ? `    <lastmod>${lastmod.slice(0, 10)}</lastmod>\n` : '') +
    `    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;

async function fetchProducts() {
    const rows = [];
    for (let from = 0; ; from += 1000) {
        const res = await fetch(
            `${url}/rest/v1/products?select=sku,updated_at,is_published,is_active,brand:brands(name),variants:product_variants(stock)&is_published=eq.true&is_active=eq.true&order=id`,
            { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } },
        );
        if (!res.ok) throw new Error(`Supabase respondió ${res.status}`);
        const page = await res.json();
        rows.push(...page);
        if (page.length < 1000) return rows;
    }
}

try {
    if (!url || !key) throw new Error('faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
    const products = (await fetchProducts()).filter(p =>
        p.sku && (p.variants || []).some(v => Number(v.stock) > 0));
    const brands = [...new Set(products.map(p => p.brand?.name).filter(Boolean))].sort();

    const urls = [
        ...STATIC_PAGES.map(([path, freq, prio]) => entry(path, freq, prio)),
        ...brands.map(b => entry(`/?marca=${encodeURIComponent(b)}`, 'daily', '0.9')),
        ...products.map(p => entry(`/producto/${encodeURIComponent(p.sku)}`, 'weekly', '0.7', p.updated_at)),
    ];
    writeFileSync('dist/sitemap.xml',
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
    console.log(`sitemap.xml: ${brands.length} marcas, ${products.length} productos`);
} catch (err) {
    console.warn(`sitemap.xml: se deja el fijo de public/ (${err.message})`);
}
