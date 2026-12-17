import { createHash } from 'node:crypto';
import net from 'node:net';
import { readStorageObject, uploadStorageObject } from './supabase-storage.js';

const PREVIEW_PREFIX = 'public/portfolio/project-previews';
const inFlight = new Map();

function isBlockedHostname(hostname) {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipVersion === 6) {
    if (lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
  }
  return false;
}

export function validatePreviewUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.length > 500) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (!parsed.hostname || isBlockedHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function previewStorageKey(normalizedUrl) {
  const hash = createHash('sha256').update(normalizedUrl, 'utf8').digest('hex');
  return `${PREVIEW_PREFIX}/${hash}.png`;
}

async function fetchThumIoScreenshot(targetUrl) {
  const endpoint = `https://image.thum.io/get/width/1280/crop/720/noanimate/${targetUrl}`;
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`thumio_${response.status}`);
  const contentType = (response.headers.get('content-type') || 'image/png').split(';', 1)[0].trim().toLowerCase();
  if (!contentType.startsWith('image/')) throw new Error('thumio_not_image');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 1000) throw new Error('thumio_empty');
  return { buffer, contentType };
}

async function fetchMicrolinkScreenshot(targetUrl) {
  const endpoint = new URL('https://api.microlink.io/');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('screenshot', 'true');
  endpoint.searchParams.set('meta', 'false');
  endpoint.searchParams.set('viewport.width', '1280');
  endpoint.searchParams.set('viewport.height', '720');

  const metaResponse = await fetch(endpoint, { signal: AbortSignal.timeout(25_000) });
  if (!metaResponse.ok) throw new Error(`preview_service_${metaResponse.status}`);
  const meta = await metaResponse.json();
  const screenshotUrl = meta?.data?.screenshot?.url;
  if (typeof screenshotUrl !== 'string' || !screenshotUrl.startsWith('https://')) {
    throw new Error('preview_url_missing');
  }

  const imageResponse = await fetch(screenshotUrl, { signal: AbortSignal.timeout(20_000) });
  if (!imageResponse.ok) throw new Error(`preview_image_${imageResponse.status}`);
  const contentType = (imageResponse.headers.get('content-type') || 'image/png').split(';', 1)[0].trim().toLowerCase();
  if (!contentType.startsWith('image/')) throw new Error('preview_not_image');
  const buffer = Buffer.from(await imageResponse.arrayBuffer());
  if (buffer.length < 100) throw new Error('preview_empty');
  return { buffer, contentType };
}

async function captureRemoteScreenshot(targetUrl) {
  try {
    return await fetchThumIoScreenshot(targetUrl);
  } catch {
    return await fetchMicrolinkScreenshot(targetUrl);
  }
}

export async function getOrCaptureProjectPreview(rawUrl, { refresh = false } = {}) {
  const targetUrl = validatePreviewUrl(rawUrl);
  if (!targetUrl) return null;

  const key = previewStorageKey(targetUrl);
  if (!refresh) {
    const cached = await readStorageObject(key).catch(() => null);
    if (cached?.buffer?.length > 100) {
      return { buffer: cached.buffer, contentType: cached.contentType || 'image/png', key };
    }
  }

  const lockKey = `${key}:${refresh ? 'refresh' : 'read'}`;
  if (inFlight.has(lockKey)) return inFlight.get(lockKey);

  const task = (async () => {
    const captured = await captureRemoteScreenshot(targetUrl);
    await uploadStorageObject(key, captured.buffer, captured.contentType, { upsert: true }).catch(() => {});
    return { buffer: captured.buffer, contentType: captured.contentType, key };
  })().finally(() => {
    inFlight.delete(lockKey);
  });

  inFlight.set(lockKey, task);
  return task;
}
