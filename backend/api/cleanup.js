import { del } from '@vercel/blob';
import { DAY, allBlobs, readPath } from '../lib/storage.js';

export default {
  async fetch(request) {
    const secret = process.env.CRON_SECRET;
    if (request.method !== 'GET' || !secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
      return new Response(null, { status: 401 });
    }
    const cutoff = Date.now() - DAY;
    const expired = (await allBlobs()).filter((blob) => (readPath(blob)?.createdAt ?? Infinity) <= cutoff);
    if (expired.length) await del(expired.map((blob) => blob.url));
    return Response.json({ removed: expired.length }, { headers: { 'Cache-Control': 'no-store' } });
  },
};
