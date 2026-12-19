import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mammoth from 'mammoth';
import { extractText as extractPdfText } from 'unpdf';
import * as XLSX from 'xlsx';
import {
  deleteStorageObject,
  getPublicStorageUrl,
  hasSupabaseStorage,
  readStorageObject,
  uploadStorageObject,
} from './supabase-storage.js';

const LOCAL_INDEX_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio', 'knowledge-store.json')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local', 'knowledge-store.json');
const SUPABASE_INDEX_KEY = 'knowledge/index.json';
const MAX_CHUNK_CHARS = 850;
const CHUNK_OVERLAP = 120;
const MAX_CHUNKS_PER_SOURCE = 200;

export const MAX_TRAINING_FILE_BYTES = 15 * 1024 * 1024;

let indexLock = Promise.resolve();
let cachedIndex = null;
let cachedBackend = '';

function withIndexLock(task) {
  const next = indexLock.then(task, task);
  indexLock = next.catch(() => {});
  return next;
}

function emptyIndex() {
  return { version: 1, sources: [], chunks: [] };
}

async function readIndexUnlocked() {
  const backend = hasSupabaseStorage() ? 'supabase' : 'local';
  if (cachedIndex && cachedBackend === backend) return cachedIndex;

  let loaded = null;
  if (backend === 'supabase') {
    try {
      const object = await readStorageObject(SUPABASE_INDEX_KEY);
      if (object?.buffer) loaded = JSON.parse(object.buffer.toString('utf8'));
    } catch {
      loaded = null;
    }
  } else if (fs.existsSync(LOCAL_INDEX_PATH)) {
    try {
      loaded = JSON.parse(fs.readFileSync(LOCAL_INDEX_PATH, 'utf8'));
    } catch {
      loaded = null;
    }
  }

  cachedBackend = backend;
  cachedIndex = loaded && Array.isArray(loaded.sources) && Array.isArray(loaded.chunks)
    ? loaded
    : emptyIndex();
  return cachedIndex;
}

async function writeIndexUnlocked(index) {
  const backend = hasSupabaseStorage() ? 'supabase' : 'local';
  const payload = JSON.stringify(index, null, 2);
  if (backend === 'supabase') {
    await uploadStorageObject(SUPABASE_INDEX_KEY, Buffer.from(payload, 'utf8'), 'application/json', { upsert: true });
  } else {
    fs.mkdirSync(path.dirname(LOCAL_INDEX_PATH), { recursive: true });
    const tmp = `${LOCAL_INDEX_PATH}.tmp`;
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, LOCAL_INDEX_PATH);
  }
  cachedBackend = backend;
  cachedIndex = index;
}

export function classifyTrainingFile(filename = '', mimeType = '') {
  const ext = path.extname(filename).toLowerCase();
  const mime = (mimeType || '').split(';', 1)[0].trim().toLowerCase();

  if (ext === '.pdf' || mime === 'application/pdf') return { kind: 'pdf', ext: '.pdf', mime: 'application/pdf' };
  if (ext === '.docx' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return { kind: 'docx', ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  if (ext === '.doc' || mime === 'application/msword') return { kind: 'doc', ext: '.doc', mime: 'application/msword' };
  if (['.xlsx', '.xls', '.csv'].includes(ext) || [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
  ].includes(mime)) {
    const resolvedExt = ['.xlsx', '.xls', '.csv'].includes(ext) ? ext : (mime === 'text/csv' ? '.csv' : '.xlsx');
    return { kind: 'sheet', ext: resolvedExt, mime: mime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  }
  if (['.txt', '.md', '.markdown', '.json'].includes(ext) || ['text/plain', 'text/markdown', 'application/json'].includes(mime)) {
    const resolvedExt = ['.txt', '.md', '.markdown', '.json'].includes(ext) ? ext : '.txt';
    return { kind: 'text', ext: resolvedExt, mime: mime || 'text/plain' };
  }
  if (['.png', '.jpg', '.jpeg', '.webp', '.avif'].includes(ext) || ['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(mime)) {
    const resolvedExt = ext || (mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg');
    return { kind: 'image', ext: resolvedExt, mime: mime || 'image/jpeg' };
  }
  return null;
}

export function chunkText(rawText) {
  const cleaned = String(rawText || '').replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];
  const chunks = [];
  let start = 0;
  while (start < cleaned.length && chunks.length < MAX_CHUNKS_PER_SOURCE) {
    let end = Math.min(cleaned.length, start + MAX_CHUNK_CHARS);
    if (end < cleaned.length) {
      const breakAt = Math.max(cleaned.lastIndexOf('\n', end), cleaned.lastIndexOf('. ', end), cleaned.lastIndexOf(' ', end));
      if (breakAt > start + Math.floor(MAX_CHUNK_CHARS * 0.55)) end = breakAt + 1;
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks;
}

async function describeImageWithGemini(buffer, mimeType, title) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return '';
  const configured = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const candidates = [...new Set([configured, 'gemini-3.5-flash-lite', 'gemini-flash-latest'])];
  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: `Extract all visible text (OCR) and describe the key factual information in this image titled "${title}" so it can be retrieved in a portfolio knowledge base. Be concise and accurate.` },
            { inlineData: { mimeType, data: buffer.toString('base64') } },
          ],
        }],
        generationConfig: { maxOutputTokens: 700, temperature: 0.1 },
      }),
      signal: AbortSignal.timeout(25_000),
    }).catch(() => null);
    if (!response) continue;
    if (response.status === 404) continue;
    if (!response.ok) return '';
    const data = await response.json().catch(() => null);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('\n').trim();
    if (text) return text;
  }
  return '';
}

export async function embedWithGemini(text) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !text) return null;
  const model = process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: { parts: [{ text: String(text).slice(0, 6000) }] },
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response?.ok) return null;
  const data = await response.json().catch(() => null);
  const values = data?.embedding?.values;
  return Array.isArray(values) && values.length > 0 ? values : null;
}

async function extractKnowledgeText(buffer, classified, { title = '', notes = '' } = {}) {
  const prefix = notes.trim() ? `Notes: ${notes.trim()}\n\n` : '';

  if (classified.kind === 'pdf') {
    const result = await extractPdfText(new Uint8Array(buffer), { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join('\n') : (result.text || '');
    return `${prefix}${text}`.trim();
  }
  if (classified.kind === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return `${prefix}${result.value || ''}`.trim();
  }
  if (classified.kind === 'doc') {
    const decoded = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return `${prefix}${decoded}`.trim();
  }
  if (classified.kind === 'sheet') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetsText = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
      return csv ? `Sheet: ${sheetName}\n${csv}` : '';
    }).filter(Boolean).join('\n\n');
    return `${prefix}${sheetsText}`.trim();
  }
  if (classified.kind === 'text') {
    return `${prefix}${buffer.toString('utf8')}`.trim();
  }
  if (classified.kind === 'image') {
    const visionText = await describeImageWithGemini(buffer, classified.mime, title);
    return `${prefix}${visionText}`.trim();
  }
  return prefix.trim();
}

export async function listKnowledgeSources() {
  return withIndexLock(async () => {
    const index = await readIndexUnlocked();
    return index.sources.map((source) => ({ ...source }));
  });
}

async function indexKnowledgeBuffer({ id, storageKey, storageBackend, storageUrl, buffer, classified, filename, title = '', notes = '' }) {
  const cleanTitle = (title || path.basename(filename, path.extname(filename)) || 'Untitled document').trim().slice(0, 140);
  const extracted = await extractKnowledgeText(buffer, classified, { title: cleanTitle, notes });
  const textChunks = chunkText(extracted);
  const effectiveChunks = textChunks.length > 0
    ? textChunks
    : [`Document "${cleanTitle}" (${classified.kind.toUpperCase()}) stored in ${storageBackend}.`];

  const chunkRecords = [];
  for (let i = 0; i < effectiveChunks.length; i += 1) {
    const text = effectiveChunks[i];
    const embedding = await embedWithGemini(`${cleanTitle}\n${text}`);
    chunkRecords.push({
      id: `${id}:${i}`,
      sourceId: id,
      index: i,
      text,
      embedding,
    });
  }

  const sourceRecord = {
    id,
    title: cleanTitle,
    filename: path.basename(filename).slice(0, 180),
    kind: classified.kind,
    mimeType: classified.mime,
    bytes: buffer.length,
    storageBackend,
    storageKey,
    storageUrl,
    chunkCount: chunkRecords.length,
    hasExtractedText: textChunks.length > 0,
    preview: effectiveChunks[0].slice(0, 220),
    createdAt: new Date().toISOString(),
  };

  await withIndexLock(async () => {
    const index = await readIndexUnlocked();
    const next = {
      version: index.version || 1,
      sources: [sourceRecord, ...index.sources],
      chunks: [...chunkRecords, ...index.chunks],
    };
    await writeIndexUnlocked(next);
  });

  return sourceRecord;
}

export async function addKnowledgeFile({ filename, mimeType, buffer, title = '', notes = '' }) {
  const classified = classifyTrainingFile(filename, mimeType);
  if (!classified) {
    throw new Error('unsupported_training_file_type');
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('training_file_empty');
  }
  if (buffer.length > MAX_TRAINING_FILE_BYTES) {
    throw new Error('training_file_too_large');
  }

  const id = randomUUID();
  const storageKey = `public/portfolio/knowledge/${id}${classified.ext}`;
  const stored = await uploadStorageObject(storageKey, buffer, classified.mime);
  return indexKnowledgeBuffer({
    id,
    storageKey,
    storageBackend: stored.backend,
    storageUrl: stored.url,
    buffer,
    classified,
    filename,
    title,
    notes,
  });
}

export async function ingestKnowledgeFromStorageKey({ storageKey, filename, mimeType, title = '', notes = '' }) {
  if (typeof storageKey !== 'string' || !/^public\/portfolio\/knowledge\/[a-f0-9-]{36}\.[a-z0-9]{1,10}$/.test(storageKey)) {
    throw new Error('knowledge_storage_key_invalid');
  }
  const classified = classifyTrainingFile(filename || storageKey, mimeType);
  if (!classified) throw new Error('unsupported_training_file_type');
  const object = await readStorageObject(storageKey);
  if (!object?.buffer || object.buffer.length === 0) throw new Error('training_file_empty');
  if (object.buffer.length > MAX_TRAINING_FILE_BYTES) throw new Error('training_file_too_large');
  const idMatch = storageKey.match(/([a-f0-9-]{36})\./);
  const id = idMatch ? idMatch[1] : randomUUID();
  return indexKnowledgeBuffer({
    id,
    storageKey,
    storageBackend: hasSupabaseStorage() ? 'supabase' : 'local',
    storageUrl: getPublicStorageUrl(storageKey),
    buffer: object.buffer,
    classified,
    filename: filename || path.basename(storageKey),
    title,
    notes,
  });
}

export async function addKnowledgeNote({ title, content }) {
  const cleanTitle = String(title || '').trim().slice(0, 140);
  const cleanContent = String(content || '').trim().slice(0, 50_000);
  if (!cleanTitle || !cleanContent) throw new Error('knowledge_note_invalid');

  const id = randomUUID();
  const textChunks = chunkText(cleanContent);
  const chunkRecords = [];
  for (let i = 0; i < textChunks.length; i += 1) {
    const text = textChunks[i];
    const embedding = await embedWithGemini(`${cleanTitle}\n${text}`);
    chunkRecords.push({
      id: `${id}:${i}`,
      sourceId: id,
      index: i,
      text,
      embedding,
    });
  }

  const sourceRecord = {
    id,
    title: cleanTitle,
    filename: null,
    kind: 'note',
    mimeType: 'text/plain',
    bytes: Buffer.byteLength(cleanContent, 'utf8'),
    storageBackend: hasSupabaseStorage() ? 'supabase' : 'local',
    storageKey: null,
    storageUrl: null,
    chunkCount: chunkRecords.length,
    hasExtractedText: true,
    preview: cleanContent.slice(0, 220),
    createdAt: new Date().toISOString(),
  };

  await withIndexLock(async () => {
    const index = await readIndexUnlocked();
    await writeIndexUnlocked({
      version: index.version || 1,
      sources: [sourceRecord, ...index.sources],
      chunks: [...chunkRecords, ...index.chunks],
    });
  });

  return sourceRecord;
}

export async function deleteKnowledgeSource(sourceId) {
  let removedKey = null;
  const deleted = await withIndexLock(async () => {
    const index = await readIndexUnlocked();
    const target = index.sources.find((item) => item.id === sourceId);
    if (!target) return false;
    removedKey = target.storageKey;
    await writeIndexUnlocked({
      version: index.version || 1,
      sources: index.sources.filter((item) => item.id !== sourceId),
      chunks: index.chunks.filter((chunk) => chunk.sourceId !== sourceId),
    });
    return true;
  });
  if (deleted && removedKey) {
    await deleteStorageObject(removedKey).catch(() => {});
  }
  return deleted;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2);
}

function lexicalScore(queryTokens, text) {
  if (!queryTokens.length) return 0;
  const hay = String(text || '').toLowerCase();
  let hits = 0;
  for (const token of queryTokens) {
    if (hay.includes(token)) hits += 1;
  }
  return hits / queryTokens.length;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function retrieveKnowledge(query, { topK = 5 } = {}) {
  const index = await withIndexLock(() => readIndexUnlocked());
  if (!index.chunks.length) return [];

  const sourceMap = new Map(index.sources.map((s) => [s.id, s]));
  const queryTokens = [...new Set(tokenize(query))];
  const hasEmbeddings = index.chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  const queryEmbedding = hasEmbeddings ? await embedWithGemini(query) : null;

  const scored = index.chunks.map((chunk) => {
    const source = sourceMap.get(chunk.sourceId);
    const lex = lexicalScore(queryTokens, `${source?.title || ''}\n${chunk.text}`);
    const sem = queryEmbedding && chunk.embedding ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding)) : 0;
    const score = queryEmbedding ? (sem * 0.72 + lex * 0.28) : lex;
    return {
      sourceId: chunk.sourceId,
      title: source?.title || 'Knowledge source',
      kind: source?.kind || 'note',
      url: source?.storageUrl || null,
      text: chunk.text,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const positive = scored.filter((item) => item.score > 0.05);
  return (positive.length ? positive : scored).slice(0, topK);
}

export function resetKnowledgeCache() {
  cachedIndex = null;
  cachedBackend = '';
}

