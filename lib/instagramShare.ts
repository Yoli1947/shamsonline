// Arma una imagen vertical para historia de Instagram (1080x1920) con la foto
// del producto, la marca, el nombre, el precio y la web, y la comparte con el
// menú del celular (donde aparece Instagram). En la compu, la descarga.
// El link del producto se copia al portapapeles para pegarlo en el sticker
// "Enlace" de la historia.

const W = 1080;
const H = 1920;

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

async function buildStoryImage(opts: { imageUrl: string; brand: string; name: string; price: string; site: string }) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Foto: ocupa el ancho y el alto disponible arriba, recortada al centro.
    const photoH = 1460;
    const img = await loadImage(opts.imageUrl);
    const scale = Math.max(W / img.width, photoH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, photoH);
    ctx.clip();
    ctx.drawImage(img, (W - dw) / 2, (photoH - dh) / 2, dw, dh);
    ctx.restore();

    const font = (weight: number, size: number) => `${weight} ${size}px Inter, Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111111';

    let y = photoH + 85;
    ctx.font = font(700, 30);
    ctx.letterSpacing = '10px';
    ctx.fillText(opts.brand.toUpperCase(), W / 2, y);
    ctx.letterSpacing = '0px';

    ctx.font = font(800, 54);
    const lines = wrapLines(ctx, opts.name.toUpperCase(), W - 140, 2);
    y += 85;
    for (const line of lines) { ctx.fillText(line, W / 2, y); y += 64; }

    ctx.font = font(600, 48);
    ctx.fillText(opts.price, W / 2, y + 20);

    ctx.font = font(500, 30);
    ctx.fillStyle = '#555555';
    ctx.letterSpacing = '4px';
    ctx.fillText(opts.site, W / 2, H - 70);
    ctx.letterSpacing = '0px';

    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('No se pudo generar la imagen');
    return blob;
}

export type InstagramShareResult = 'shared' | 'downloaded' | 'cancelled' | 'error';

export async function shareToInstagram(opts: { imageUrl: string; brand: string; name: string; price: number; url: string }): Promise<InstagramShareResult> {
    try { await navigator.clipboard?.writeText(opts.url); } catch { /* sin permiso de portapapeles */ }

    let blob: Blob;
    try {
        blob = await buildStoryImage({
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
