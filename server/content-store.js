import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { projects as seedProjects, skills as seedSkills } from '../src/data/content.js';
import { getPublicStorageUrl, hasSupabaseStorage, readStorageObject, uploadStorageObject } from './supabase-storage.js';

const LOCAL_STORE_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio', 'portfolio-content.json')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local', 'portfolio-content.json');
const SUPABASE_CONTENT_KEY = 'portfolio/content.json';

const PROJECT_FIELDS = ['id', 'category', 'name', 'status', 'tags', 'demo', 'tone', 'mark', 'kind', 'description', 'imageKey'];
const SKILL_FIELDS = ['id', 'name', 'description', 'items'];
const PROJECT_CATEGORIES = new Set(['web', 'ai', 'business', 'dev']);
const PROJECT_STATUSES = new Set(['live', 'development', 'concept']);
const PROJECT_TONES = new Set(['violet', 'ochre', 'pink', 'blue', 'green', 'cyan', 'mint']);
const ASSET_KEY_PATTERN = /^public\/portfolio\/(portrait|cv|project)\/[a-f0-9-]{36}\.(jpg|png|webp|avif|pdf)$/;
const SAFE_DATABASE_ERROR_CODES = new Set(['ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_PARSE_ERROR', 'ER_DUP_ENTRY', 'ER_NO_SUCH_TABLE', 'ER_DATA_TOO_LONG', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST']);

let pool;
let initialization;
let localLock = Promise.resolve();

function useLocalStore() {
  return !process.env.DATABASE_URL;
}

function withLocalLock(task) {
  const next = localLock.then(task, task);
  localLock = next.catch(() => {});
  return next;
}

function pruneLocalMap(map, now) {
  if (!isPlainObject(map)) return {};
  const kept = {};
  for (const [key, entry] of Object.entries(map)) {
    if (entry && Number(entry.expiresAt) > now) kept[key] = entry;
  }
  return kept;
}

function writeLocalRecord(record) {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  const tempPath = `${LOCAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(record, null, 2), 'utf8');
  fs.renameSync(tempPath, LOCAL_STORE_PATH);
}

function readLocalRecord() {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    const initial = { content: initialContent(), revision: 1, sessions: {}, nonces: {} };
    writeLocalRecord(initial);
    return initial;
  }
  const parsed = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, 'utf8'));
  return {
    content: parsed.content,
    revision: Number(parsed.revision) || 1,
    sessions: isPlainObject(parsed.sessions) ? parsed.sessions : {},
    nonces: isPlainObject(parsed.nonces) ? parsed.nonces : {},
  };
}

async function readSupabaseContentRecord() {
  const existing = await readStorageObject(SUPABASE_CONTENT_KEY).catch(() => null);
  if (existing?.buffer) {
    try {
      const parsed = JSON.parse(existing.buffer.toString('utf8'));
      const valid = validateContent(parsed.content);
      if (valid.ok) {
        return { content: valid.value, revision: Number(parsed.revision) || 1 };
      }
    } catch {
      // Fall through to seed initial content if stored JSON is corrupted.
    }
  }
  const initial = { content: initialContent(), revision: 1 };
  await uploadStorageObject(
    SUPABASE_CONTENT_KEY,
    Buffer.from(JSON.stringify(initial, null, 2), 'utf8'),
    'application/json',
    { upsert: true },
  );
  return initial;
}

async function writeSupabaseContentRecord(content, revision) {
  await uploadStorageObject(
    SUPABASE_CONTENT_KEY,
    Buffer.from(JSON.stringify({ content, revision }, null, 2), 'utf8'),
    'application/json',
    { upsert: true },
  );
}

export function initialContent() {
  return {
    projects: seedProjects.map(({ number: _number, ...project }) => ({ ...project, description: project.description || '', imageKey: project.imageKey || null })),
    skills: seedSkills.map((group) => ({ ...group, name: group.name || '', description: group.description || '' })),
    portraitKey: null,
    cvKey: null,
  };
}

export function safeDatabaseErrorCode(error) {
  return SAFE_DATABASE_ERROR_CODES.has(error?.code) ? error.code : 'DATABASE_ERROR';
}

function poolOptions(dsn) {
  let url;
  try {
    url = new URL(dsn);
  } catch {
    throw new Error('database_configuration_invalid');
  }
  if (!['mysql:', 'mysql2:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
    throw new Error('database_configuration_invalid');
  }

  const options = {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    waitForConnections: true,
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 240000,
    queueLimit: 0,
    connectTimeout: 10000,
    enableKeepAlive: true,
    charset: 'utf8mb4',
  };

  const sslValue = url.searchParams.get('ssl');
  const sslMode = url.searchParams.get('ssl-mode') || url.searchParams.get('sslMode');
  if (sslValue) {
    if (sslValue === 'true' || sslValue === '1') options.ssl = { rejectUnauthorized: true };
    else if (sslValue.startsWith('{')) {
      try { options.ssl = JSON.parse(sslValue); } catch { throw new Error('database_configuration_invalid'); }
    } else if (sslValue !== 'false' && sslValue !== '0') {
      options.ssl = { rejectUnauthorized: true };
    }
  } else if (sslMode && !['disabled', 'disable', 'none'].includes(sslMode.toLowerCase())) {
    options.ssl = { rejectUnauthorized: true };
  }
  return options;
}

function getPool() {
  if (pool) return pool;
  const dsn = process.env.DATABASE_URL;
  if (!dsn) throw new Error('database_not_configured');
  pool = mysql.createPool(poolOptions(dsn));
  return pool;
}

export async function initializeContentStore() {
  if (useLocalStore()) {
    if (hasSupabaseStorage()) return withLocalLock(() => readSupabaseContentRecord().then(() => true));
    return withLocalLock(() => { readLocalRecord(); return true; });
  }
  if (initialization) return initialization;
  initialization = (async () => {
    const database = getPool();
    await database.execute(`CREATE TABLE IF NOT EXISTS portfolio_schema_migrations (
      version INT UNSIGNED NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await database.execute(`CREATE TABLE IF NOT EXISTS portfolio_content (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      content_json LONGTEXT NOT NULL,
      revision INT UNSIGNED NOT NULL DEFAULT 1,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await database.execute(`CREATE TABLE IF NOT EXISTS portfolio_owner_sessions (
      token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
      email VARCHAR(320) NOT NULL,
      expires_at BIGINT UNSIGNED NOT NULL,
      KEY portfolio_owner_sessions_expiry (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await database.execute(`CREATE TABLE IF NOT EXISTS portfolio_oauth_nonces (
      token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
      redirect_uri VARCHAR(2048) NOT NULL,
      expires_at BIGINT UNSIGNED NOT NULL,
      KEY portfolio_oauth_nonces_expiry (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const seed = JSON.stringify(initialContent());
    await database.execute('INSERT IGNORE INTO portfolio_content (id, content_json, revision) VALUES (1, ?, 1)', [seed]);
    await database.execute('INSERT IGNORE INTO portfolio_schema_migrations (version) VALUES (1), (2)');
    return true;
  })().catch((error) => {
    initialization = null;
    throw error;
  });
  return initialization;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function onlyFields(value, fields) {
  return isPlainObject(value) && Object.keys(value).every((key) => fields.includes(key));
}

function boundedText(value, maxLength, { required = false } = {}) {
  if (typeof value !== 'string' || value.length > maxLength) return false;
  if (required && !value.trim()) return false;
  return value === value.trim() && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value);
}

function validList(value, maximum, itemLength) {
  return Array.isArray(value) && value.length <= maximum && value.every((item) => boundedText(item, itemLength, { required: true })) && new Set(value.map((item) => item.toLocaleLowerCase())).size === value.length;
}

function validAssetKey(value, kind) {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string' || !ASSET_KEY_PATTERN.test(value) || value.split('/')[2] !== kind) return false;
  return kind === 'cv' ? value.endsWith('.pdf') : !value.endsWith('.pdf');
}

export function validateContent(input) {
  const errors = [];
  if (!onlyFields(input, ['projects', 'skills', 'portraitKey', 'cvKey'])) return { ok: false, errors: ['content_shape_invalid'] };
  if (!Array.isArray(input.projects) || input.projects.length > 100) errors.push('projects_invalid');
  if (!Array.isArray(input.skills) || input.skills.length > 50) errors.push('skills_invalid');
  if (!validAssetKey(input.portraitKey, 'portrait')) errors.push('portrait_key_invalid');
  if (!validAssetKey(input.cvKey, 'cv') || (input.cvKey && !input.cvKey.endsWith('.pdf'))) errors.push('cv_key_invalid');

  if (Array.isArray(input.projects) && input.projects.length <= 100) {
    const ids = new Set();
    for (const project of input.projects) {
      if (!onlyFields(project, PROJECT_FIELDS)) { errors.push('project_fields_invalid'); break; }
      const pErrors = [];
      if (!boundedText(project.id, 48, { required: true }) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.id)) pErrors.push('project_id');
      else if (ids.has(project.id)) pErrors.push('project_duplicate_id');
      if (!PROJECT_CATEGORIES.has(project.category)) pErrors.push('project_category');
      if (!PROJECT_STATUSES.has(project.status)) pErrors.push('project_status');
      if (!PROJECT_TONES.has(project.tone)) pErrors.push('project_tone');
      if (!boundedText(project.name, 120, { required: true })) pErrors.push('project_name');
      if (!validList(project.tags, 20, 60)) pErrors.push('project_tags');
      if (!(project.demo === null || (boundedText(project.demo, 500, { required: true }) && isHttpsUrl(project.demo)))) pErrors.push('project_demo_https_url');
      if (!boundedText(project.mark, 30, { required: true })) pErrors.push('project_mark');
      if (!boundedText(project.kind, 60, { required: true })) pErrors.push('project_kind');
      if (!boundedText(project.description, 1000)) pErrors.push('project_description');
      if (!validAssetKey(project.imageKey, 'project')) pErrors.push('project_image');
      if (pErrors.length) errors.push(...pErrors);
      ids.add(project.id);
    }
  }

  if (Array.isArray(input.skills) && input.skills.length <= 50) {
    const ids = new Set();
    for (const group of input.skills) {
      if (!onlyFields(group, SKILL_FIELDS)) { errors.push('skill_fields_invalid'); break; }
      const valid = boundedText(group.id, 48, { required: true }) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(group.id)
        && !ids.has(group.id)
        && boundedText(group.name, 80, { required: !seedSkills.some((defaultGroup) => defaultGroup.id === group.id) })
        && boundedText(group.description, 240)
        && validList(group.items, 40, 60);
      if (!valid) errors.push('skill_group_invalid');
      ids.add(group.id);
    }
  }

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return {
    ok: true,
    value: {
      projects: input.projects.map((project) => Object.fromEntries(PROJECT_FIELDS.map((field) => [field, field === 'imageKey' ? (project.imageKey ?? null) : project[field]]))),
      skills: input.skills.map((group) => Object.fromEntries(SKILL_FIELDS.map((field) => [field, group[field]]))),
      portraitKey: input.portraitKey,
      cvKey: input.cvKey,
    },
  };
}

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function readPortfolioContent() {
  if (useLocalStore()) {
    return withLocalLock(async () => {
      if (hasSupabaseStorage()) {
        return readSupabaseContentRecord();
      }
      const record = readLocalRecord();
      const valid = validateContent(record.content);
      if (!valid.ok) throw new Error('content_record_invalid');
      return { content: valid.value, revision: Number(record.revision) };
    });
  }
  await initializeContentStore();
  const [rows] = await getPool().execute('SELECT content_json, revision FROM portfolio_content WHERE id = 1 LIMIT 1');
  if (!rows.length) throw new Error('content_record_missing');
  let parsed;
  try { parsed = JSON.parse(rows[0].content_json); } catch { throw new Error('content_record_invalid'); }
  const valid = validateContent(parsed);
  if (!valid.ok) throw new Error('content_record_invalid');
  return { content: valid.value, revision: Number(rows[0].revision) };
}

export async function savePortfolioContent(content, expectedRevision) {
  const validated = validateContent(content);
  if (!validated.ok) return { saved: false, invalid: true, errors: validated.errors };
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision > 0xffffffff) {
    return { saved: false, invalid: true, errors: ['revision_invalid'] };
  }
  if (useLocalStore()) {
    return withLocalLock(async () => {
      if (hasSupabaseStorage()) {
        const record = await readSupabaseContentRecord();
        if (record.revision !== expectedRevision) return { saved: false, conflict: true };
        const nextRevision = expectedRevision + 1;
        await writeSupabaseContentRecord(validated.value, nextRevision);
        return { saved: true, content: validated.value, revision: nextRevision };
      }
      const record = readLocalRecord();
      if (record.revision !== expectedRevision) return { saved: false, conflict: true };
      const nextRevision = expectedRevision + 1;
      writeLocalRecord({ ...record, content: validated.value, revision: nextRevision });
      return { saved: true, content: validated.value, revision: nextRevision };
    });
  }
  await initializeContentStore();
  const [result] = await getPool().execute(
    'UPDATE portfolio_content SET content_json = ?, revision = revision + 1 WHERE id = 1 AND revision = ?',
    [JSON.stringify(validated.value), expectedRevision],
  );
  if (result.affectedRows !== 1) return { saved: false, conflict: true };
  return { saved: true, content: validated.value, revision: expectedRevision + 1 };
}

async function pruneExpiredAuthRecords(now) {
  const database = getPool();
  await database.execute('DELETE FROM portfolio_owner_sessions WHERE expires_at <= ? LIMIT 100', [now]);
  await database.execute('DELETE FROM portfolio_oauth_nonces WHERE expires_at <= ? LIMIT 100', [now]);
}

export async function storeOwnerSession(tokenHash, email, expiresAt) {
  if (useLocalStore()) {
    return withLocalLock(() => {
      const now = Math.floor(Date.now() / 1000);
      const record = readLocalRecord();
      const sessions = pruneLocalMap(record.sessions, now);
      sessions[tokenHash] = { email, expiresAt };
      writeLocalRecord({ ...record, sessions, nonces: pruneLocalMap(record.nonces, now) });
    });
  }
  await initializeContentStore();
  const now = Math.floor(Date.now() / 1000);
  await pruneExpiredAuthRecords(now);
  await getPool().execute(
    'INSERT INTO portfolio_owner_sessions (token_hash, email, expires_at) VALUES (?, ?, ?)',
    [tokenHash, email, expiresAt],
  );
}

export async function findOwnerSession(tokenHash, now = Math.floor(Date.now() / 1000)) {
  if (useLocalStore()) {
    return withLocalLock(() => {
      const record = readLocalRecord();
      const entry = Object.hasOwn(record.sessions, tokenHash) ? record.sessions[tokenHash] : null;
      return entry && Number(entry.expiresAt) > now ? { email: entry.email, expiresAt: Number(entry.expiresAt) } : null;
    });
  }
  await initializeContentStore();
  const [rows] = await getPool().execute(
    'SELECT email, expires_at FROM portfolio_owner_sessions WHERE token_hash = ? AND expires_at > ? LIMIT 1',
    [tokenHash, now],
  );
  return rows.length ? { email: rows[0].email, expiresAt: Number(rows[0].expires_at) } : null;
}

export async function deleteOwnerSession(tokenHash) {
  if (useLocalStore()) {
    return withLocalLock(() => {
      const record = readLocalRecord();
      if (!Object.hasOwn(record.sessions, tokenHash)) return false;
      const sessions = { ...record.sessions };
      delete sessions[tokenHash];
      writeLocalRecord({ ...record, sessions });
      return true;
    });
  }
  await initializeContentStore();
  const [result] = await getPool().execute('DELETE FROM portfolio_owner_sessions WHERE token_hash = ?', [tokenHash]);
  return result.affectedRows === 1;
}

export async function storeOAuthNonce(tokenHash, redirectUri, expiresAt) {
  if (useLocalStore()) {
    return withLocalLock(() => {
      const now = Math.floor(Date.now() / 1000);
      const record = readLocalRecord();
      const nonces = pruneLocalMap(record.nonces, now);
      nonces[tokenHash] = { redirectUri, expiresAt };
      writeLocalRecord({ ...record, sessions: pruneLocalMap(record.sessions, now), nonces });
    });
  }
  await initializeContentStore();
  const now = Math.floor(Date.now() / 1000);
  await pruneExpiredAuthRecords(now);
  await getPool().execute(
    'INSERT INTO portfolio_oauth_nonces (token_hash, redirect_uri, expires_at) VALUES (?, ?, ?)',
    [tokenHash, redirectUri, expiresAt],
  );
}

export async function consumeOAuthNonce(tokenHash, redirectUri, now = Math.floor(Date.now() / 1000)) {
  if (useLocalStore()) {
    return withLocalLock(() => {
      const record = readLocalRecord();
      const entry = Object.hasOwn(record.nonces, tokenHash) ? record.nonces[tokenHash] : null;
      if (!entry || entry.redirectUri !== redirectUri || Number(entry.expiresAt) <= now) return false;
      const nonces = { ...record.nonces };
      delete nonces[tokenHash];
      writeLocalRecord({ ...record, nonces });
      return true;
    });
  }
  await initializeContentStore();
  const [result] = await getPool().execute(
    'DELETE FROM portfolio_oauth_nonces WHERE token_hash = ? AND redirect_uri = ? AND expires_at > ?',
    [tokenHash, redirectUri, now],
  );
  return result.affectedRows === 1;
}

export function contentWithPublicAssetUrls(content) {
  return {
    ...content,
    projects: content.projects.map((project, index) => ({
      ...project,
      number: String(index + 1).padStart(2, '0'),
      imageUrl: project.imageKey ? getPublicStorageUrl(project.imageKey) : null,
    })),
    portraitUrl: content.portraitKey ? getPublicStorageUrl(content.portraitKey) : null,
    cvUrl: content.cvKey ? getPublicStorageUrl(content.cvKey) : null,
  };
}

export async function closeContentStore() {
  if (!pool) return;
  const activePool = pool;
  pool = null;
  initialization = null;
  await activePool.end();
}
