// Botones de la página /links (el link de la biografía de Instagram).
// Se editan desde el admin (Link en Bio) y se guardan en site_settings
// 'bio_links' como [{ label, url }]. Si no hay nada guardado, se usan estos.
export const BIO_LINKS_SETTING = 'bio_links';

export type BioLink = { label: string; url: string };

export const WHATSAPP_URL = `https://wa.me/5493412175258?text=${encodeURIComponent('¡Hola! Quería hacerles una consulta sobre sus productos 😊')}`;

export const DEFAULT_BIO_LINKS: BioLink[] = [
    { label: 'Ver toda la tienda', url: '/' },
    { label: 'Hunter', url: '/?marca=HUNTER#new' },
    { label: 'Perramus', url: '/?marca=PERRAMUS#new' },
    { label: 'Nautica', url: '/?marca=NAUTICA#new' },
    { label: '🔥 Sale | Last Chance', url: '/sale' },
    { label: '🎁 Gift Cards', url: '/gift-cards' },
    { label: '💬 Consultanos por WhatsApp', url: WHATSAPP_URL },
];

export const BIO_STORES = [
    'Perramus · Hunter: Córdoba 1543 (Plaza Pringles)',
    'Perramus · Hunter · Nautica: Córdoba 1646',
    'Perramus · Hunter: Shopping del Siglo, Pte. Roca 844, Local 110',
    'Perramus · Hunter · Nautica: Fisherton Plaza, Alberto J. Paz 1065 bis',
    'Monacle Tienda Hunter: Pte. Roca 871',
];

export function parseBioLinks(value: string | null | undefined): BioLink[] {
    try {
        const list = value ? JSON.parse(value) : null;
        if (Array.isArray(list)) {
            const clean = list.filter(l => l && typeof l.label === 'string' && typeof l.url === 'string' && l.label.trim() && l.url.trim());
            if (clean.length) return clean;
        }
    } catch { /* valor inválido */ }
    return DEFAULT_BIO_LINKS;
}
