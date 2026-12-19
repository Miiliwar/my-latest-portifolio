import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const LOCAL_STORAGE_ROOT = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local');
const DEFAULT_BUCKET = 'portfolio-assets';

let cachedKey = '';
let cachedClient = null;
const ensuredBuckets = new Set();

function getSupabaseServerKey() {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!key || key.startsWith('sb_publishable_')) return '';
  return key;
}

export function hasSupabaseStorage() {
  return Boolean(process.env.SUPABASE_URL?.trim() && getSupabaseServerKey());
}

export function getSupabaseBucket() {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || DEFAULT_BUCKET;
}

export function getSupabaseClient() {
  if (!hasSupabaseStorage()) return null;
  const url = process.env.SUPABASE_URL.trim();
  const key = getSupabaseServerKey();
  const cacheIdentity = `${url}::${key}`;
  if (cachedClient && cachedKey === cacheIdentity) return cachedClient;
  cachedKey = cacheIdentity;
  ensuredBuckets.clear();
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

async function ensureBucket(client, bucket) {
  if (ensuredBuckets.has(bucket)) return;
  const { error } = await client.storage.getBucket(bucket);
  if (error) {
    const { error: createError } = await client.storage.createBucket(bucket, {
      public: true,
      fileSizeLimit: 20 * 1024 * 1024,
    });
    if (createError && !/already exists|duplicate/i.test(createError.message || '')) {
      throw new Error(`supabase_bucket_unavailable: ${createError.message}`);
    }
  }
  ensuredBuckets.add(bucket);
}

function safeLocalPath(key) {
  const normalized = key.replace(/^\/+/, '');
  const destination = path.resolve(LOCAL_STORAGE_ROOT, normalized);
  if (!destination.startsWith(`${LOCAL_STORAGE_ROOT}${path.sep}`)) {
    throw new Error('storage_key_invalid');
  }
  return destination;
}

export function getPublicStorageUrl(key) {
  if (!key) return null;
  if (hasSupabaseStorage()) {
    const client = getSupabaseClient();
    const bucket = getSupabaseBucket();
    const { data } = client.storage.from(bucket).getPublicUrl(key);
    if (data?.publicUrl) return data.publicUrl;
  }
  return `/manus-storage/${key}`;
}

export async function createSignedStorageUpload(key) {
  if (!hasSupabaseStorage()) return null;
  const client = getSupabaseClient();
  const bucket = getSupabaseBucket();
  await ensureBucket(client, bucket);
  const { data, error } = await client.storage.from(bucket).createSignedUploadUrl(key);
  if (error || !data?.signedUrl) {
    throw new Error(`supabase_presign_failed: ${error?.message || 'unknown'}`);
  }
  return {
    signedUrl: data.signedUrl,
    key,
    url: getPublicStorageUrl(key),
    bucket,
  };
}

export async function uploadStorageObject(key, body, contentType, { upsert = false } = {}) {
  if (hasSupabaseStorage()) {
    const client = getSupabaseClient();
    const bucket = getSupabaseBucket();
    await ensureBucket(client, bucket);
    const { error } = await client.storage.from(bucket).upload(key, body, { contentType, upsert });
    if (error) throw new Error(`supabase_upload_failed: ${error.message}`);
    return { backend: 'supabase', bucket, key, url: getPublicStorageUrl(key) };
  }

  const destination = safeLocalPath(key);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, body);
  return { backend: 'local', bucket: 'local', key, url: `/manus-storage/${key}` };
}

export async function readStorageObject(key) {
  if (hasSupabaseStorage()) {
    const client = getSupabaseClient();
    const bucket = getSupabaseBucket();
    const { data, error } = await client.storage.from(bucket).download(key);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), contentType: data.type || 'application/octet-stream' };
  }

  const source = safeLocalPath(key);
  if (!fs.existsSync(source)) return null;
  return { buffer: fs.readFileSync(source), contentType: 'application/octet-stream' };
}

export async function deleteStorageObject(key) {
  if (!key) return;
  if (hasSupabaseStorage()) {
    const client = getSupabaseClient();
    const bucket = getSupabaseBucket();
    await client.storage.from(bucket).remove([key]);
    return;
  }

  const target = safeLocalPath(key);
  if (fs.existsSync(target)) fs.unlinkSync(target);
}

