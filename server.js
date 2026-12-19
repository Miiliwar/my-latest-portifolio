import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminRoutes } from './server/admin-routes.js';
import { recordAnalyticsEvent } from './server/analytics.js';
import { createChatHandler } from './server/chat.js';
import { createContactHandler } from './server/contact.js';
import { contentWithPublicAssetUrls, initializeContentStore, readPortfolioContent, safeDatabaseErrorCode } from './server/content-store.js';
import { getOrCaptureProjectPreview, validatePreviewUrl } from './server/project-preview.js';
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
const localStorageDirectory = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio', 'public', 'portfolio')
  : path.join(projectRoot, '.local', 'public', 'portfolio');

app.disable('x-powered-by');
app.post('/api/chat', express.json({ limit: '16kb', strict: true }), createChatHandler());
app.use(express.json({ limit: '700kb', strict: true }));
app.post('/api/contact', createContactHandler());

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

app.get('/api/project-preview', async (request, response) => {
  const targetUrl = validatePreviewUrl(request.query.url);
  if (!targetUrl) return response.status(400).json({ error: 'preview_url_invalid' });
  try {
    const preview = await getOrCaptureProjectPreview(targetUrl);
    if (!preview) return response.status(404).end();
    response.setHeader('Content-Type', preview.contentType);
    response.setHeader('Cache-Control', 'public, max-age=86400');
    return response.status(200).send(preview.buffer);
  } catch {
    return response.status(502).json({ error: 'preview_unavailable' });
  }
});

app.get('/api/cv', async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const { content } = await readPortfolioContent();
    if (!content.cvKey) return response.status(404).json({ error: 'cv_not_uploaded' });
    const inline = request.query.inline === '1';
    const disposition = `${inline ? 'inline' : 'attachment'}; filename="Million-Wariso-CV.pdf"`;
    const object = await readStorageObject(content.cvKey);
    if (object?.buffer) {
      response.setHeader('Content-Type', 'application/pdf');
      response.setHeader('Content-Disposition', disposition);
      return response.status(200).send(object.buffer);
    }
    const { cvUrl } = contentWithPublicAssetUrls(content);
    if (cvUrl && cvUrl.startsWith('https://')) {
      return response.redirect(302, cvUrl);
    }
    return response.status(404).json({ error: 'cv_not_found' });
  } catch {
    return response.status(503).json({ error: 'cv_unavailable' });
  }
});

app.post('/api/analytics', async (request, response) => {
  const type = typeof request.body?.type === 'string' ? request.body.type : '';
  const projectId = typeof request.body?.projectId === 'string' ? request.body.projectId : '';
  const ok = await recordAnalyticsEvent(type, projectId).catch(() => false);
  return response.status(ok ? 202 : 400).json({ ok });
});

app.use('/api/admin', adminRoutes);

app.use('/api', (_request, response) => {
  response.status(503).json({ error: 'service_not_configured' });
});

app.get('/manus-storage/public/portfolio/:kind/:file', async (request, response, next) => {
  const { kind, file } = request.params;
  if (!['portrait', 'cv', 'knowledge', 'project', 'project-previews'].includes(kind) || !/^[a-f0-9-]{36,64}\.[a-z0-9]{1,8}$/.test(file)) {
    return response.status(404).end();
  }
  const downloadHeader = kind === 'cv' && request.query.download === '1'
    ? 'attachment; filename="Million-Wariso-CV.pdf"'
    : null;
  if (hasSupabaseStorage()) {
    try {
      const object = await readStorageObject(`public/portfolio/${kind}/${file}`);
      if (!object) return response.status(404).end();
      response.setHeader('Content-Type', object.contentType);
      if (downloadHeader) response.setHeader('Content-Disposition', downloadHeader);
      response.setHeader('Cache-Control', 'public, max-age=3600');
      return response.status(200).send(object.buffer);
    } catch {
      return response.status(502).end();
    }
  }
  return next();
});
function publicRequestOrigin(request) {
  const hostHeader = (request.get('x-forwarded-host') || request.get('host') || '').split(',', 1)[0].trim();
  if (!hostHeader || !/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(hostHeader)) return '';
  const forwardedProto = (request.get('x-forwarded-proto') || '').split(',', 1)[0].trim().toLowerCase();
  const protocol = forwardedProto === 'https' || forwardedProto === 'http'
    ? forwardedProto
    : (request.secure ? 'https' : 'http');
  return `${protocol}://${hostHeader}`;
}

app.get('/robots.txt', (request, response) => {
  const origin = publicRequestOrigin(request);
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /admin', 'Disallow: /embed', 'Disallow: /api/'];
  if (origin) lines.push(`Sitemap: ${origin}/sitemap.xml`);
  response.setHeader('Content-Type', 'text/plain; charset=utf-8');
  response.setHeader('Cache-Control', 'public, max-age=3600');
  return response.status(200).send(`${lines.join('\n')}\n`);
});

app.get('/sitemap.xml', (request, response) => {
  const origin = publicRequestOrigin(request);
  const base = origin || 'http://localhost:3000';
  const lastmod = new Date().toISOString().slice(0, 10);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${base}/</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
    '</urlset>',
  ].join('\n');
  response.setHeader('Content-Type', 'application/xml; charset=utf-8');
  response.setHeader('Cache-Control', 'public, max-age=3600');
  return response.status(200).send(`${xml}\n`);
});

app.use('/manus-storage/public/portfolio', express.static(localStorageDirectory, { fallthrough: true, maxAge: '1h' }));
app.use('/manus-storage', (_request, response) => response.status(404).end());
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
