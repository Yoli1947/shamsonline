// Arma una imagen vertical para historia de Instagram (1080x1920) con la foto
// del producto, la marca, el nombre, el precio y la web, y la comparte con el
// menú del celular (donde aparece Instagram). En la compu, la descarga.
// El link del producto se copia al portapapeles para pegarlo en el sticker
// "Enlace" de la historia.

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    img.src = src;
});

// Parte el texto en líneas que entren en el ancho dado (máximo maxLines).
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth || !line) line = test;
        else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
        const kept = lines.slice(0, maxLines);
        kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…';
        return kept;
    }
    return lines;
}

export type InstagramImageFormat = 'story' | 'post' | 'photo';

// Medidas de cada formato: historia 9:16; publicación 4:5 con texto abajo;
// "photo" es 4:5 solo con la foto (para las fotos extra de un carrusel).
const LAYOUTS = {
    story: { w: 1080, h: 1920, photoH: 1460, brand: 30, name: 54, lineH: 64, price: 48, site: 30, gap: 85 },
    post: { w: 1080, h: 1350, photoH: 1020, brand: 24, name: 42, lineH: 50, price: 38, site: 0, gap: 62 },
    photo: { w: 1080, h: 1350, photoH: 1350, brand: 0, name: 0, lineH: 0, price: 0, site: 0, gap: 0 },
};

export async function buildInstagramImage(opts: {
    format: InstagramImageFormat; imageUrl: string; brand?: string; name?: string; price?: string; site?: string;
}) {
    const L = LAYOUTS[opts.format];
    const canvas = document.createElement('canvas');
    canvas.width = L.w;
    canvas.height = L.h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, L.w, L.h);

    // Foto: ocupa todo el ancho y el alto reservado arriba, recortada al centro.
    const img = await loadImage(opts.imageUrl);
    const scale = Math.max(L.w / img.width, L.photoH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, L.w, L.photoH);
    ctx.clip();
    ctx.drawImage(img, (L.w - dw) / 2, (L.photoH - dh) / 2, dw, dh);
    ctx.restore();

    if (opts.format !== 'photo') {
        const font = (weight: number, size: number) => `${weight} ${size}px Inter, Helvetica, Arial, sans-serif`;
        const cx = L.w / 2;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#111111';

        let y = L.photoH + L.gap;
        ctx.font = font(700, L.brand);
        ctx.letterSpacing = `${Math.round(L.brand / 3)}px`;
        ctx.fillText((opts.brand || '').toUpperCase(), cx, y);
        ctx.letterSpacing = '0px';

        ctx.font = font(800, L.name);
        const lines = wrapLines(ctx, (opts.name || '').toUpperCase(), L.w - 140, 2);
        y += L.gap;
        for (const line of lines) { ctx.fillText(line, cx, y); y += L.lineH; }

        if (opts.price) {
            ctx.font = font(600, L.price);
            ctx.fillText(opts.price, cx, y + L.price * 0.4);
        }

        if (L.site && opts.site) {
            ctx.font = font(500, L.site);
            ctx.fillStyle = '#555555';
            ctx.letterSpacing = '4px';
            ctx.fillText(opts.site, cx, L.h - 70);
            ctx.letterSpacing = '0px';
        }
    }

    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('No se pudo generar la imagen');
    return blob;
}

export type InstagramShareResult = 'shared' | 'downloaded' | 'cancelled' | 'error';

export async function shareToInstagram(opts: { imageUrl: string; brand: string; name: string; price: number; url: string }): Promise<InstagramShareResult> {
    try { await navigator.clipboard?.writeText(opts.url); } catch { /* sin permiso de portapapeles */ }

    let blob: Blob;
    try {
        blob = await buildInstagramImage({
            format: 'story',
            imageUrl: opts.imageUrl,
            brand: opts.brand,
            name: opts.name,
            price: `$${opts.price.toLocaleString('es-AR')}`,
            site: new URL(opts.url).host.replace(/^www\./, ''),
        });
    } catch {
        return 'error';
    }

    const fileName = `${opts.name.replace(/[^\w]+/g, '-').toLowerCase()}.jpg`;
    const file = new File([blob], fileName, { type: 'image/jpeg' });

    // Solo en celular/tablet: en la compu el menú de compartir no ofrece Instagram.
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches;
    if (isTouchDevice && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return 'shared';
        } catch (err: any) {
            return err?.name === 'AbortError' ? 'cancelled' : 'error';
        }
    }

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return 'downloaded';
}
