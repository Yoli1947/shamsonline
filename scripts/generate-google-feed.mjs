// Genera dist/google-feed.xml después del build: el listado de productos para
// Google Merchant Center (Google Shopping gratis). Sale cada producto publicado,
// con foto y con stock, con el mismo precio que muestra la tienda.
// En Merchant Center se carga como feed programado desde
// https://multibrandrosario.com/google-feed.xml. Si no puede leer la base, no
// corta el build.
import { writeFileSync } from 'node:fs';
import { loadEnv } from 'vite';

const SITE_URL = 'https://multibrandrosario.com';

const env = loadEnv('production', process.cwd(), 'VITE_');
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_ANON_KEY;

const xml = (s) => String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Igual que cleanProductName de lib/products.ts.
const cleanName = (name) => (name || '')
    .replace(/\s*\d+X\d+\s*/gi, ' ')
    .replace(/\bPROMO\b|\bPROMOCIÓN\b|\bPROMOCION\b/gi, ' ')
    .replace(/\s*[([]\s*([a-z0-9]{1,4})\s*[)\]]\s*/gi, ' ')
    .replace(/\s+/g, ' ').trim();

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

const GENDER = { MUJER: 'female', HOMBRE: 'male', UNISEX: 'unisex' };
const money = (n) => `${Number(n).toFixed(2)} ARS`;

async function fetchProducts() {
    const rows = [];
    const select = 'id,sku,name,description,gender,price,sale_price,compare_at_price,brand:brands(name),category:categories(name),images:product_images(url,is_primary,sort_order),variants:product_variants(stock,size,is_active)';
    for (let from = 0; ; from += 1000) {
        const res = await fetch(
            `${url}/rest/v1/products?select=${select}&is_published=eq.true&is_active=eq.true&order=id`,
            { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } },
        );
        if (!res.ok) throw new Error(`Supabase respondió ${res.status}`);
        const page = await res.json();
        rows.push(...page);
        if (page.length < 1000) return rows;
    }
}

function item(p) {
    const stock = (p.variants || []).filter(v => v.is_active !== false && Number(v.stock) > 0);
    if (!p.sku || !stock.length || !(Number(p.price) > 0)) return null;
    const images = [...(p.images || [])]
        .sort((a, b) => (!!a.is_primary !== !!b.is_primary ? (a.is_primary ? -1 : 1) : (a.sort_order ?? 0) - (b.sort_order ?? 0)))
        .map(i => i.url).filter(Boolean);
    if (!images.length) return null;

    // Mismo precio que la tienda (lib/products.ts): se cobra sale_price si es
    // menor; el precio tachado es compare_at_price o, si no, el precio de lista.
    const shown = Number(p.sale_price) > 0 && Number(p.sale_price) < Number(p.price) ? Number(p.sale_price) : Number(p.price);
    const regular = Math.max(Number(p.price), Number(p.compare_at_price) || 0);

    const brand = p.brand?.name || 'Multibrand';
    const name = titleCase(cleanName(p.name));
    const title = name.toLowerCase().startsWith(brand.toLowerCase()) ? name : `${titleCase(brand)} ${name}`;
    const description = (p.description || '').trim() || `${title}. Comprá online en Multibrand Rosario con envío a todo el país.`;
    const sizes = [...new Set(stock.map(v => (v.size || '').trim()).filter(Boolean))];
    const gender = GENDER[(p.gender || '').toUpperCase()];

    const f = [
        ['g:id', p.sku],
        ['g:title', title.slice(0, 150)],
        ['g:description', description.slice(0, 5000)],
        ['g:link', `${SITE_URL}/producto/${encodeURIComponent(p.sku)}`],
        ['g:image_link', images[0]],
        ...images.slice(1, 11).map(u => ['g:additional_image_link', u]),
        ['g:availability', 'in_stock'],
        ['g:condition', 'new'],
        ['g:price', money(regular > shown ? regular : shown)],
        ...(regular > shown ? [['g:sale_price', money(shown)]] : []),
        ['g:brand', titleCase(brand)],
        ['g:mpn', p.sku],
        ['g:product_type', p.category?.name || ''],
        ...(gender ? [['g:gender', gender], ['g:age_group', 'adult']] : []),
        ...(sizes.length ? [['g:size', sizes.join(', ').slice(0, 100)]] : []),
    ].filter(([, v]) => v !== '');
    return `    <item>\n${f.map(([k, v]) => `      <${k}>${xml(v)}</${k}>`).join('\n')}\n    </item>`;
}

try {
    if (!url || !key) throw new Error('faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
    const items = (await fetchProducts()).map(item).filter(Boolean);
    writeFileSync('dist/google-feed.xml',
        `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n` +
        `    <title>Multibrand Rosario</title>\n    <link>${SITE_URL}</link>\n    <description>Hunter, Perramus y Nautica en Rosario</description>\n` +
        `${items.join('\n')}\n  </channel>\n</rss>\n`);
    console.log(`google-feed.xml: ${items.length} productos`);
} catch (err) {
    console.warn(`google-feed.xml: no se generó (${err.message})`);
}
