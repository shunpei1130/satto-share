import { list } from '@vercel/blob';

export const PREFIX = 'share/';
export const DAY = 24 * 60 * 60 * 1000;
export const MAX_FILE = 4000000;
export const MAX_TEXT = 64000;

const pathPattern = /^share\/([0-9]{13})-([a-f0-9]{24})-(text|file)-([A-Za-z0-9_-]*)$/;

export async function allBlobs() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 200 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

export function readPath(blob) {
  const match = pathPattern.exec(blob.pathname);
  if (!match) return null;
  const [, timestamp, random, kind, encoded] = match;
  const label = Buffer.from(encoded, 'base64url').toString('utf8');
  return {
    id: timestamp + '-' + random,
    kind,
    createdAt: Number(timestamp),
    ...(kind === 'text' ? { preview: label } : { name: label }),
  };
}
