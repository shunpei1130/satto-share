import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { get, list, put } from '@vercel/blob';
import { DAY, MAX_FILE, MAX_TEXT, PREFIX, allBlobs, readPath } from '../lib/storage.js';

function authorized(request) {
  const digest = process.env.SHARE_KEY_SHA256;
  const secret = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  return Boolean(secret && /^[a-f0-9]{64}$/.test(digest ?? '') &&
    timingSafeEqual(createHash('sha256').update(secret).digest(), Buffer.from(digest, 'hex')));
}

async function readBody(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

export default {
  async fetch(request) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Vary': 'Origin',
    });
    const respond = (status, body = null) => new Response(body, { status, headers });
    const json = (data, status = 200) => {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return respond(status, JSON.stringify(data));
    };
    const origin = request.headers.get('origin');
    if (origin && origin !== process.env.SITE_ORIGIN) return respond(403);
    if (origin) headers.set('Access-Control-Allow-Origin', origin);

    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'authorization, content-type, x-share-type, x-share-name');
      headers.set('Access-Control-Max-Age', '600');
      return respond(204);
    }
    if (!authorized(request)) return respond(401);

    try {
      const now = Date.now();
      const id = new URL(request.url).searchParams.get('item');
      if (request.method === 'GET' && id !== null) {
        if (!/^[0-9]{13}-[a-f0-9]{24}$/.test(id) || now - Number(id.slice(0, 13)) >= DAY) return respond(404);
        const { blobs } = await list({ prefix: PREFIX + id + '-', limit: 1 });
        const entry = blobs[0];
        const metadata = entry && readPath(entry);
        if (!metadata) return respond(404);
        const blob = await get(entry.pathname, { access: 'private', useCache: false });
        if (!blob || blob.statusCode !== 200) return respond(404);
        headers.set('Content-Type', metadata.kind === 'text' ? 'text/plain; charset=utf-8' : 'application/octet-stream');
        headers.set('Content-Disposition', 'attachment');
        return respond(200, blob.stream);
      }

      if (request.method === 'GET') {
        const entries = (await allBlobs()).map(readPath).filter((entry) => entry && now - entry.createdAt < DAY);
        return json(entries.sort((a, b) => b.createdAt - a.createdAt));
      }

      if (request.method !== 'POST') return respond(405);
      const kind = request.headers.get('x-share-type');
      if (kind !== 'text' && kind !== 'file') return respond(400);
      const bytes = await readBody(request, kind === 'text' ? MAX_TEXT : MAX_FILE);
      if (bytes === null) return respond(413);
      let label;
      if (kind === 'text') {
        const text = bytes.toString('utf8');
        if (!text.trim()) return respond(400);
        label = Array.from(text).slice(0, 100).join('');
      } else {
        try {
          label = decodeURIComponent(request.headers.get('x-share-name') ?? '');
        } catch {
          return respond(400);
        }
        if (!label || /[\x00-\x1f\x7f/\\]/.test(label) || Buffer.byteLength(label) > 255) return respond(400);
      }
      const active = (await allBlobs()).filter((blob) => now - (readPath(blob)?.createdAt ?? 0) < DAY);
      const activeBytes = active.reduce((total, blob) => total + blob.size, 0);
      if (active.length >= 50 || activeBytes + bytes.length > 50000000) return respond(429);

      const item = now + '-' + randomBytes(12).toString('hex');
      const pathname = PREFIX + item + '-' + kind + '-' + Buffer.from(label).toString('base64url');
      await put(pathname, bytes, {
        access: 'private',
        contentType: kind === 'text' ? 'text/plain; charset=utf-8' : 'application/octet-stream',
      });
      return json({ id: item }, 201);
    } catch (error) {
      console.error('Share storage operation failed', error.name);
      return respond(502);
    }
  },
};
