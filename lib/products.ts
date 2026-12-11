// Mapea productos crudos de Supabase (con sus joins de brand/category/images/variants)
// al shape de Product que usa el storefront. Extraído de Store.tsx para poder
// reutilizarlo en otras páginas (ej. SaleLastChance) sin duplicar la lógica.

// Cuántos días se considera "ingreso reciente" para mostrarlo primero en la tienda.
const RECENT_DAYS = 30;

export function mapProductsToUI(dbProducts: any[]) {
    const cleanProductName = (name: string) => {
        if (!name) return 'Sin Nombre';
        let cleaned = name;
        cleaned = cleaned.replace(/\s*\d+X\d+\s*/gi, ' ');
        cleaned = cleaned.replace(/\bPROMO\b|\bPROMOCIÓN\b|\bPROMOCION\b/gi, ' ');
        cleaned = cleaned.replace(/\s*[\(\[]\s*([a-z0-9]{1,4})\s*[\)\]]\s*/gi, ' ');
        return cleaned.replace(/\s+/g, ' ').trim();
    };

    const mapped = dbProducts.map((p: any) => {
        const GENDER_VALUES = ['Mujer', 'Hombre', 'Unisex'];
        let features = p.features || [];
        if (p.gender) {
            // Si tiene género en DB, reemplazar cualquier género viejo en features
            features = features.filter((f: string) => !GENDER_VALUES.includes(f));
            const normalizedGender = p.gender.charAt(0).toUpperCase() + p.gender.slice(1).toLowerCase();
            features.push(normalizedGender);
        }
        // Si gender es null, conservar el género que ya estaba en features

        const galleryImages: any[] = [];
        if (p.images && p.images.length > 0) {
            // La DB no garantiza el orden de las fotos embebidas: la principal va
            // primero y el resto respeta el orden que se definió en el admin.
            [...p.images]
                .sort((a: any, b: any) => {
                    if (!!a.is_primary !== !!b.is_primary) return a.is_primary ? -1 : 1;
                    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
                })
                .forEach((img: any) => galleryImages.push({ url: img.url, color: img.alt_text || 'Principal', isPrimary: !!img.is_primary }));
        }

        const legacyUrls = [p.image_url, p.image_url_2, p.image_url_3, p.image_url_4].filter(Boolean);
        legacyUrls.forEach(url => {
            if (!galleryImages.some(gi => gi.url === url)) {
                galleryImages.push({ url, color: 'Principal', isPrimary: false });
            }
        });

        // La "imagen principal" que se marca a mano en el editor de producto
        // (ProductForm.jsx, is_primary) es la que debe mostrarse como foto de
        // portada en toda la tienda — típicamente la del modelo con la prenda
        // puesta, a diferencia de fotos planas/de detalle que vienen después.
        const primaryImage = galleryImages.find(gi => gi.isPrimary);

        return {
            id: p.id,
            name: cleanProductName(p.name),
            brand: p.brand?.name || 'MULTIBRAND',
            price: p.sale_price && p.sale_price < p.price ? p.sale_price : p.price,
            originalPrice: p.price,
            compareAtPrice: p.compare_at_price && p.compare_at_price > p.price ? p.compare_at_price : null,
            image: primaryImage?.url || galleryImages[0]?.url || 'https://via.placeholder.com/400x500?text=No+Image',
            images: galleryImages.map(gi => gi.url),
            imageObjects: galleryImages,
            category: p.category?.name || 'General',
            description: p.description || '',
            features: features,
            variants: p.variants,
            is_published: p.is_published,
            is_active: p.is_active,
            sort_order: p.sort_order,
            createdAt: p.created_at || null,
            season: p.season || null,
            brandCardUrl: p.brand?.card_image_url,
            is_featured: p.is_featured,
            isSalePick: !!p.is_sale_pick,
            isAnticipoSS27: !!p.is_anticipo_ss27,
            sku: p.sku || null
        };
    });

    return mapped.sort(compareStoreProducts);
}

type SortableProduct = { createdAt?: string | null; sort_order?: number; name?: string };

// Orden por defecto de la tienda:
//  1. Ingresos de los últimos RECENT_DAYS días, del más nuevo al más viejo
//     (van antes que el orden manual: si no, los sort_order viejos los tapan).
//  2. Orden manual (sort_order) del admin.
//  3. El resto, del más nuevo al más viejo.
export function isRecentProduct(p: SortableProduct) {
    const recentSince = new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000).toISOString();
    return !!p.createdAt && p.createdAt >= recentSince;
}

export function compareStoreProducts(a: SortableProduct, b: SortableProduct) {
    const recentA = isRecentProduct(a);
    const recentB = isRecentProduct(b);
    if (recentA !== recentB) return recentA ? -1 : 1;

    if (!recentA) {
        const sortA = a.sort_order || 99999;
        const sortB = b.sort_order || 99999;
        if (sortA !== sortB) return sortA - sortB;
    }
    if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
        return a.createdAt < b.createdAt ? 1 : -1;
    }
    return (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' });
}

// Accesorios (gorras, bolsos, mochilas, paraguas...): van después de la ropa y
// el calzado. En el storefront `category` es el nombre (string).
export function isAccessoryProduct(p: { category?: any }) {
    const cat = String((typeof p.category === 'string' ? p.category : p.category?.name) || '').toUpperCase();
    return cat.includes('ACCESORIO') || cat.includes('BOLSO') || cat.includes('CARTERA');
}

// Temporada de verano (PV25, PV26, PV27...).
export function isSummerProduct(p: { season?: string | null }) {
    return (p.season || '').toUpperCase().startsWith('PV');
}

// Temporada de invierno (OI25, OI26...).
export function isWinterProduct(p: { season?: string | null }) {
    return (p.season || '').toUpperCase().startsWith('OI');
}

// Grupo de la grilla: 0 ropa/calzado de verano o nuevos, 1 accesorios nuevos,
// 2 ropa/calzado del resto, 3 accesorios del resto.
export function getStoreTier(p: SortableProduct & { category?: any; season?: string | null }) {
    if (isAccessoryProduct(p)) return isRecentProduct(p) ? 1 : 3;
    return isRecentProduct(p) || isSummerProduct(p) ? 0 : 2;
}

// Marcas que van primero dentro de la ropa/calzado nuevos.
const PRIORITY_BRANDS = ['PERRAMUS', 'HUNTER'];
export function isPriorityBrand(p: { brand?: any }) {
    const brand = String((typeof p.brand === 'string' ? p.brand : p.brand?.name) || '').toUpperCase();
    return PRIORITY_BRANDS.includes(brand);
}

// Shorts (no las botas "Original Short" de Hunter).
export function isShortProduct(p: { name?: string; category?: any }) {
    const name = (p.name || '').toUpperCase();
    const cat = String((typeof p.category === 'string' ? p.category : p.category?.name) || '').toUpperCase();
    return /\bSHORTS?\b/.test(name) && !/\bBOOTS?\b/.test(name) && !cat.includes('CALZADO');
}

// Orden dentro de la ropa/calzado nuevos: primero Perramus, después Hunter,
// después sus shorts, después las demás marcas (Nautica...).
export function getNewArrivalRank(p: { brand?: any; name?: string; category?: any }) {
    if (!isPriorityBrand(p)) return 3;
    if (isShortProduct(p)) return 2;
    const brand = String((typeof p.brand === 'string' ? p.brand : p.brand?.name) || '').toUpperCase();
    return brand === 'PERRAMUS' ? 0 : 1;
}

// Ordena la ropa/calzado de verano o nuevos según getNewArrivalRank, pero
// intercalando Perramus y Hunter: dos Perramus, un Hunter, y así.
export function orderNewArrivals<T extends { brand?: any; name?: string; category?: any }>(items: T[]): T[] {
    const byRank = (r: number) => items.filter(p => getNewArrivalRank(p) === r);
    const perramus = byRank(0);
    const hunter = byRank(1);
    const mixed: T[] = [];
    while (perramus.length || hunter.length) {
        mixed.push(...perramus.splice(0, 2), ...hunter.splice(0, 1));
    }
    return [...mixed, ...byRank(2), ...byRank(3)];
}

// Cada color de un artículo es un producto aparte cuyo SKU solo cambia en las
// letras finales (ej. P11101051H habano, P11101051V verde), a veces seguidas
// de un número (P147C7501V3 verde bosque). El "código base" es el SKU sin eso.
// Colores cargados con un código que no coincide con el resto del artículo
// (SKU -> código base del artículo). No se corrige en la base porque el SKU
// puede estar atado a la sincronización de stock.
export const SKU_BASE_ALIASES: Record<string, string> = {
    P301091V: 'P22301091', // Campera Fily Visón (la Negra es P22301091N)
    P201075N: 'P12201075', // Sobretodo Cass Negro (los demás son P12201075C/A)
    P24980675C: 'P24680675', // Blusa Salamanca Crudo (la Negra es P24680675N)
    P145B8503E: 'P145B8500', // Chomba Phanter Esmeralda (las demás son P145B8500)
    NU1230168P: 'NU1230167', // Campera Altamar Piedra (Negra y Marino son NU1230167)
};

export const getBaseSku = (sku?: string | null) => {
    const clean = sku?.trim() || '';
    if (SKU_BASE_ALIASES[clean]) return SKU_BASE_ALIASES[clean];
    const match = clean.match(/^(.*\d)[A-Za-z]+\d?$/);
    // El código base necesita 4 números seguidos (HW2251) o al menos 5 en total
    // (Nautica usa códigos como NU142C653).
    return match && (/\d{4,}/.test(match[1]) || (match[1].match(/\d/g) || []).length >= 5) ? match[1] : null;
};

// SKUs con alias que pertenecen a un código base (para buscarlos en la base).
export const aliasSkusFor = (base: string) =>
    Object.keys(SKU_BASE_ALIASES).filter(sku => SKU_BASE_ALIASES[sku] === base);

// Indumentaria (no calzado, bolsos, gorras, accesorios ni cafetería): solo en
// estos artículos se juntan los colores en una sola tarjeta.
const NOT_APPAREL_CATEGORY = /accesorio|calzado|bolso|cartera|gorro|mochila|sombrero|gorra|cafeter/i;
const NOT_APPAREL_NAME = /\b(bota|botas|boot|boots|bag|backpack|tote|cap|mug|tumbler|crossbody|sling|mochila|bolso|gorra|paraguas)\b/i;
const NOT_APPAREL_BRAND = /^(bialetti|stanley)$/i;
const isApparel = (p: any) =>
    !NOT_APPAREL_CATEGORY.test(p.category || '') &&
    !NOT_APPAREL_NAME.test(p.name || '') &&
    !NOT_APPAREL_BRAND.test(String(p.brand || '').trim());

// Colores que van sí o sí en la tarjeta (los que tienen foto de modelo cuando la
// regla de "más fotos" elegiría otro), con el nombre del color. Si el color
// está agotado igual se muestra, con "<Color> agotado", siempre que otro color
// del artículo tenga stock.
const PREFERRED_COLORS: Record<string, string> = {
    P24680676V: 'Verde',  // Blusa Mallorca
    HM0006261V: 'Verde',  // Hunter Original Mens Block
    P22301690V: 'Verde',  // Chaqueta Newland (agotada en verde)
};

export type CollapsedProduct<T> = T & { colorCount?: number; soldOutColor?: string };

// En la grilla, cada prenda aparece una sola vez aunque tenga varios colores:
// en el lugar del color mejor ubicado va el color preferido o, si no hay, el de
// más fotos (casi siempre el que tiene fotos con modelo; si empatan, el de más
// stock). Los demás colores se ven al abrir el producto ("Disponible en N
// colores"). Se aplica después de los filtros, así que si se busca o filtra un
// talle o nombre que solo tiene uno de los colores, aparece ese.
// allProducts (el catálogo entero) sirve para traer un color preferido que
// quedó afuera de la lista por no tener stock.
export function collapseColorSiblings<T extends { sku?: string | null; images?: string[]; variants?: { stock?: number }[]; is_published?: boolean; is_active?: boolean }>(items: T[], allProducts: T[] = []): CollapsedProduct<T>[] {
    const baseOf = (p: T) => (isApparel(p) ? getBaseSku(p.sku) : null);
    const groups = new Map<string, T[]>();
    for (const p of items) {
        const base = baseOf(p);
        if (base) groups.set(base, [...(groups.get(base) || []), p]);
    }
    const stock = (p: T) => (p.variants || []).reduce((s, v) => s + (v.stock || 0), 0);
    const skuOf = (p: T) => (p.sku || '').trim();
    const soldOutPreferred = new Map<string, T>();
    for (const p of allProducts) {
        const base = baseOf(p);
        if (base && PREFERRED_COLORS[skuOf(p)] && stock(p) === 0 && p.is_published !== false && p.is_active !== false && (p.images?.length || 0) > 0) {
            soldOutPreferred.set(base, p);
        }
    }
    const preferred = (p: T) => (PREFERRED_COLORS[skuOf(p)] ? 1 : 0);
    const used = new Set<string>();
    const out: CollapsedProduct<T>[] = [];
    for (const p of items) {
        const base = baseOf(p);
        const group = base ? groups.get(base)! : null;
        const extra = base ? soldOutPreferred.get(base) : undefined;
        const count = (group?.length || 0) + (extra && !group?.includes(extra) ? 1 : 0);
        if (!group || count < 2) { out.push(p); continue; }
        if (used.has(base!)) continue;
        used.add(base!);
        if (extra && !group.includes(extra) && group.some(g => stock(g) > 0)) {
            out.push({ ...extra, colorCount: count, soldOutColor: PREFERRED_COLORS[skuOf(extra)] });
            continue;
        }
        const rep = [...group].sort((a, b) => preferred(b) - preferred(a) || (b.images?.length || 0) - (a.images?.length || 0) || stock(b) - stock(a))[0];
        out.push({ ...rep, colorCount: count });
    }
    return out;
}

// Ordena la grilla en filas por marca: una fila de Perramus, una de Hunter,
// otra de Perramus, una de Nautica, y se repite (cols = productos por fila).
// Cada marca conserva su orden interno. Solo se arman filas completas: si a una
// marca no le alcanza para una fila se salta, y lo que sobra de cada marca va
// al final, junto con las demás marcas.
const BRAND_ROW_PATTERN = ['PERRAMUS', 'HUNTER', 'PERRAMUS', 'NAUTICA'];
export function arrangeBrandRows<T extends { brand?: any }>(items: T[], cols: number): T[] {
    const brandOf = (p: T) => String((typeof p.brand === 'string' ? p.brand : p.brand?.name) || '').toUpperCase().trim();
    const queues = new Map<string, T[]>(BRAND_ROW_PATTERN.map(b => [b, [] as T[]]));
    const others: T[] = [];
    for (const p of items) (queues.get(brandOf(p)) || others).push(p);
    const out: T[] = [];
    while ([...queues.values()].some(q => q.length >= cols)) {
        for (const brand of BRAND_ROW_PATTERN) {
            const q = queues.get(brand)!;
            if (q.length >= cols) out.push(...q.splice(0, cols));
        }
    }
    const leftovers = items.filter(p => queues.get(brandOf(p))?.includes(p));
    return [...out, ...leftovers, ...others];
}

// Línea de producto: primera palabra significativa del nombre, sin la marca
// (ej. "HUNTER SCUBA JOGGER NEGRO" -> "SCUBA").
const BRAND_WORDS = new Set(['HUNTER', 'PERRAMUS', 'NAUTICA']);
const getProductLine = (name?: string) =>
    (name || '').toUpperCase().split(/\s+/).find(w => w.length > 1 && !BRAND_WORDS.has(w)) || '';

// Reordena mezclando: evita que los colores del mismo artículo queden en la
// misma fila (ventana de 4) y que dos productos de la misma línea queden
// pegados. Respeta el orden original todo lo posible: en cada lugar pone el
// primer producto pendiente que no choque; si todos chocan, el primero.
export function spreadSimilarProducts<T extends { sku?: string | null; name?: string; id?: string }>(items: T[]): T[] {
    const ARTICLE_WINDOW = 4;
    const LINE_WINDOW = 1;
    const pending = items.map(item => ({
        item,
        article: getBaseSku(item.sku) || item.sku || item.id || '',
        line: getProductLine(item.name),
    }));
    const result: typeof pending = [];
    while (pending.length) {
        const recentArticles = result.slice(-ARTICLE_WINDOW).map(p => p.article);
        const recentLines = result.slice(-LINE_WINDOW).map(p => p.line);
        let idx = pending.findIndex(p => !recentArticles.includes(p.article) && !recentLines.includes(p.line));
        if (idx === -1) idx = pending.findIndex(p => !recentArticles.includes(p.article));
        if (idx === -1) idx = 0;
        result.push(pending.splice(idx, 1)[0]);
    }
    return result.map(p => p.item);
}

// Descuento "real" de SALE: solo cuenta cuando el producto tiene compareAtPrice
// (el precio tachado + "-X% OFF" que se ve en la tarjeta). No cuenta el precio
// más bajo por sale_price (mecanismo legado) ni el descuento genérico por
// transferencia, que se aplican a casi todo el catálogo y no son una oferta
// puntual del producto.
export function getDiscountPct(p: any): number {
    const isOnSale = !!p.compareAtPrice && p.compareAtPrice > p.originalPrice;
    if (!isOnSale) return 0;
    return Math.round((1 - p.originalPrice / p.compareAtPrice) * 100);
}

// Prendas que vienen con travel bag (bolsa para guardarlas). Se detecta por la
// descripción: "travel bag" o una "bolsa" que en la misma frase habla de
// guardar la prenda, hacerla packable o viajes ("Bolsa para guardar prenda",
// "bolsa para hacer la prenda packable", "Bolsa packable para viajes"...).
const TRAVEL_BAG_RE = /travel\s*bag|\bbolsa\b[^.\n]{0,40}(guard|packable|viaje)/i;
export function hasTravelBag(p: { description?: string | null }) {
    return TRAVEL_BAG_RE.test(p.description || '');
}

// Prendas de lino (o con lino en la composición). Se busca en la descripción
// sin el nombre, porque "LINO" también se usa como nombre de color.
export function hasLinen(p: { name?: string; description?: string | null }) {
    let text = p.description || '';
    if (p.name) text = text.split(p.name).join(' ');
    return /\blino\b/i.test(text);
}

// Prendas reversibles (lo dice la descripción).
export function isReversible(p: { description?: string | null }) {
    return /\breversible\b/i.test(p.description || '');
}

// Prendas con mangas, abrigo, chaleco o campera interna desmontable. No
// cuentan la capucha, la correa, la pechera, el cuello ni el borde de piel de
// la capucha, ni lo que solo "simula" ser desmontable (Betim).
const DETACHABLE_RE = /mangas\s+y\s+capucha\s+desmontables|(manga|abrigo|chaleco|campera interna|abrigo de piel)s?\b((?!capucha)[^.\n]){0,40}?desmontables?/i;
export function isDetachable(p: { name?: string; description?: string | null }) {
    let text = p.description || '';
    if (p.name) text = text.split(p.name).join(' ');
    return DETACHABLE_RE.test(text);
}

// Prendas de fibras naturales: lo dice la descripción ("fibras vegetales y
// naturales", "fibra natural") o son de ramio. "linen feel" no es lino real.
export function hasNaturalFibers(p: { name?: string; description?: string | null }) {
    const text = (p.description || '').replace(/linen feel/gi, '');
    return /fibras?\s+(\w+\s+y\s+)?naturale?s?\b/i.test(text) || /\bramio\b/i.test(text);
}
