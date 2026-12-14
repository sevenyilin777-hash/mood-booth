import { getStore } from '@netlify/blobs';
import worker from '../../services/photo-share/worker/index.js';

// Adapt storage only. Both hosts share validation, expiry, pickup UI and downloads.
export function blobBucket(store) {
  const read = async key => {
    const entry = await store.getWithMetadata(key, { type: 'stream' });
    if (!entry) return null;
    return {
      body: entry.data,
      size: entry.metadata.size,
      customMetadata: entry.metadata,
      text: () => new Response(entry.data).text(),
    };
  };
  return {
    get: read,
    async head(key) {
      const entry = await store.getMetadata(key);
      return entry && { customMetadata: entry.metadata };
    },
    put(key, value, options) {
      const data = typeof value === 'string'
        ? value
        : new Blob([value]);
      const size = typeof data === 'string' ? new Blob([data]).size : data.size;
      return store.set(key, data, { metadata: { ...options?.customMetadata, size } });
    },
    delete: keys => Promise.all([keys].flat().map(key => store.delete(key))),
    async list({ prefix, limit }) {
      for await (const { blobs } of store.list({ prefix, paginate: true })) {
        return { objects: blobs.slice(0, limit) };
      }
      return { objects: [] };
    },
  };
}

export default async function handle(request, context) {
  const url = new URL(request.url);
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const headers = new Headers(request.headers);
  headers.set('CF-Connecting-IP', context.ip || 'unknown');
  const store = getStore({ name: 'mood-booth-photos', consistency: 'strong' });
  const env = { BUCKET: blobBucket(store) };
  const part = headers.get('X-Upload-Part');
  const parts = headers.get('X-Upload-Parts');
  if (url.pathname !== '/api/photos' || request.method !== 'POST' || (part === null && parts === null)) {
    return worker.fetch(new Request(request, { headers }), env, context);
  }

  const ticket = headers.get('X-Upload-Ticket') || '';
  if (!/^\d{13}-[a-f\d-]{36}$/.test(ticket) || Number(ticket.slice(0, 13)) < Date.now()) {
    return new Response(null, { status: 403 });
  }
  const ticketKey = `tickets/${ticket}`;
  if (await store.get(ticketKey) !== url.origin) return new Response(null, { status: 403 });

  const keyFor = index => `${ticketKey}-part-${index}`;
  if (part !== null) {
    if (!/^[0-6]$/.test(part) || parts !== null) return new Response(null, { status: 400 });
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 3 * 1024 * 1024) return new Response(null, { status: 413 });
    await store.set(keyFor(part), bytes);
    return new Response(null, { status: 204 });
  }

  if (!/^[2-7]$/.test(parts)) return new Response(null, { status: 400 });
  const keys = Array.from({ length: Number(parts) }, (_, index) => keyFor(index));
  const chunks = await Promise.all(keys.map(key => store.get(key, { type: 'blob' })));
  if (chunks.some(chunk => !chunk)) return new Response(null, { status: 409 });
  const png = new Blob(chunks, { type: 'image/png' });
  headers.set('Content-Length', String(png.size));
  const response = await worker.fetch(new Request(url, { method: 'POST', headers, body: png }), env, context);
  if (response.ok) context.waitUntil(env.BUCKET.delete(keys));
  return response;
}

export const config = {
  path: ['/api/upload-session', '/api/photos', '/p/:id', '/image/:file'],
};
