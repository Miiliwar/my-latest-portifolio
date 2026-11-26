import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminRoutes } from './server/admin-routes.js';
import { createChatHandler } from './server/chat.js';
import { contentWithPublicAssetUrls, initializeContentStore, readPortfolioContent, safeDatabaseErrorCode } from './server/content-store.js';
import { hasSupabaseStorage, readStorageObject } from './server/supabase-storage.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(projectRoot, '.env');
if (fs.existsSync(envFile)) {
  for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!Object.hasOwn(process.env, key)) process.env[key] = value;
  }
}

const app = express();
const outputDirectory = path.join(projectRoot, 'dist');
const localStorageDirectory = path.join(projectRoot, '.local', 'public', 'portfolio');

app.disable('x-powered-by');
app.post('/api/chat', express.json({ limit: '16kb', strict: true }), createChatHandler());
app.use(express.json({ limit: '700kb', strict: true }));

app.get('/healthz', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.get('/api/content', async (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const { content } = await readPortfolioContent();
    return response.status(200).json(contentWithPublicAssetUrls(content));
  } catch (error) {
    console.error('portfolio_public_content_read_failed', safeDatabaseErrorCode(error));
    return response.status(503).json({ error: 'content_store_unavailable' });
  }
});

app.use('/api/admin', adminRoutes);

app.use('/api', (_request, response) => {
  response.status(503).json({ error: 'service_not_configured' });
});

app.get('/manus-storage/public/portfolio/:kind/:file', async (request, response, next) => {
  const { kind, file } = request.params;
  if (!['portrait', 'cv', 'knowledge'].includes(kind) || !/^[a-f0-9-]{36}\.[a-z0-9]{1,8}$/.test(file)) {
    return next();
  }
  if (!hasSupabaseStorage()) return next();
  try {
    const object = await readStorageObject(`public/portfolio/${kind}/${file}`);
    if (!object) return response.status(404).end();
    response.setHeader('Content-Type', object.contentType);
    response.setHeader('Cache-Control', 'public, max-age=3600');
    return response.status(200).send(object.buffer);
  } catch {
    return response.status(502).end();
  }
});
app.use('/manus-storage/public/portfolio', express.static(localStorageDirectory, { fallthrough: true, maxAge: '1h' }));
app.use(express.static(outputDirectory, { index: false, fallthrough: true, maxAge: '1h' }));
app.use((request, response, next) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  response.sendFile(path.join(outputDirectory, 'index.html'), (error) => {
    if (error) next(error);
  });
});

app.use((error, _request, response, _next) => {
  if (error?.type === 'entity.too.large') return response.status(413).json({ error: 'request_too_large' });
  if (error?.type === 'entity.parse.failed') return response.status(400).json({ error: 'invalid_json' });
  response.status(500).json({ error: 'internal_server_error' });
});

async function startServer() {
  try {
    await initializeContentStore();
    const port = Number(process.env.PORT) || 3000;
    app.listen(port, '0.0.0.0', () => console.log(`Portfolio server listening on port ${port}`));
  } catch (error) {
    // Deliberately log only a whitelisted driver code, never configuration or SQL details.
    console.error('portfolio_database_initialization_failed', safeDatabaseErrorCode(error));
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) void startServer();

export { app, startServer };
