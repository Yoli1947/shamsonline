// Supabase Edge Function: instagram-publish
// Publica en la cuenta de Instagram de la tienda (publicación, carrusel o
// historia) desde el admin. Solo la pueden usar administradores (is_admin()).
//
// Requiere una cuenta de Instagram profesional (empresa o creador) y un token
// con permiso de publicación de contenido. Se guardan como secretos:
//   supabase secrets set IG_USER_ID=... IG_ACCESS_TOKEN=...
// El token puede ser de "Instagram con inicio de sesión de Instagram"
// (empieza con IG..., usa graph.instagram.com) o de "Instagram con inicio de
// sesión de Facebook" (usa graph.facebook.com).
//
// DEPLOY: supabase functions deploy instagram-publish
//
// Body:
//   { action: 'status' }                       → { configured, username }
//   { action: 'publish', type: 'post' | 'carousel' | 'story',
//     image_urls: string[], caption?: string }  → { id, permalink }
// Las imágenes deben ser JPEG con URL pública (Instagram las descarga).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getCorsHeaders } from '../_shared/cors.ts';

const API_VERSION = 'v27.0';

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    // Solo administradores.
    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: isAdmin, error: adminError } = await userClient.rpc('is_admin');
    if (adminError || isAdmin !== true) return json({ error: 'Solo administradores' }, 403);

    const igUserId = Deno.env.get('IG_USER_ID');
    const token = Deno.env.get('IG_ACCESS_TOKEN');
    const body = await req.json().catch(() => ({}));

    if (!igUserId || !token) {
      return json(body.action === 'status'
        ? { configured: false }
        : { error: 'Instagram todavía no está conectado (faltan IG_USER_ID / IG_ACCESS_TOKEN)' }, body.action === 'status' ? 200 : 400);
    }

    const host = token.startsWith('IG') ? 'https://graph.instagram.com' : 'https://graph.facebook.com';
    const graph = async (path: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'GET') => {
      const qs = new URLSearchParams({ ...params, access_token: token });
      const res = method === 'GET'
        ? await fetch(`${host}/${API_VERSION}/${path}?${qs}`)
        : await fetch(`${host}/${API_VERSION}/${path}`, { method: 'POST', body: qs });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error?.error_user_msg || data.error?.message || `Instagram respondió ${res.status}`);
      return data;
    };

    if (body.action === 'status') {
      try {
        const me = await graph(igUserId, { fields: 'username' });
        return json({ configured: true, username: me.username });
      } catch (err) {
        return json({ configured: true, error: (err as Error).message });
      }
    }

    if (body.action !== 'publish') return json({ error: 'Acción desconocida' }, 400);

    const type = body.type as 'post' | 'carousel' | 'story';
    const imageUrls: string[] = Array.isArray(body.image_urls) ? body.image_urls.filter((u: unknown) => typeof u === 'string' && u.startsWith('https://')) : [];
    const caption = typeof body.caption === 'string' ? body.caption.slice(0, 2200) : '';
    if (!['post', 'carousel', 'story'].includes(type)) return json({ error: 'Tipo inválido' }, 400);
    if (imageUrls.length === 0) return json({ error: 'Falta la imagen' }, 400);
    if (type === 'carousel' && (imageUrls.length < 2 || imageUrls.length > 10)) return json({ error: 'El carrusel lleva de 2 a 10 fotos' }, 400);

    // Instagram procesa cada imagen antes de poder publicarla: esperamos a que esté lista.
    const waitReady = async (containerId: string) => {
      for (let i = 0; i < 20; i++) {
        const { status_code } = await graph(containerId, { fields: 'status_code' });
        if (status_code === 'FINISHED') return;
        if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new Error('Instagram no pudo procesar la imagen');
        await new Promise(r => setTimeout(r, 1500));
      }
      throw new Error('Instagram tardó demasiado en procesar la imagen');
    };

    let creationId: string;
    if (type === 'story') {
      const c = await graph(`${igUserId}/media`, { image_url: imageUrls[0], media_type: 'STORIES' }, 'POST');
      creationId = c.id;
    } else if (type === 'post') {
      const c = await graph(`${igUserId}/media`, { image_url: imageUrls[0], caption }, 'POST');
      creationId = c.id;
    } else {
      const children: string[] = [];
      for (const url of imageUrls) {
        const c = await graph(`${igUserId}/media`, { image_url: url, is_carousel_item: 'true' }, 'POST');
        children.push(c.id);
      }
      for (const id of children) await waitReady(id);
      const c = await graph(`${igUserId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption }, 'POST');
      creationId = c.id;
    }

    await waitReady(creationId);
    const published = await graph(`${igUserId}/media_publish`, { creation_id: creationId }, 'POST');
    let permalink: string | null = null;
    try { permalink = (await graph(published.id, { fields: 'permalink' })).permalink || null; } catch { /* opcional */ }

    return json({ id: published.id, permalink });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
