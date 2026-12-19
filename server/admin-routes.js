import { randomUUID } from 'node:crypto';
import express from 'express';
import {
  clearOAuthNonceCookie,
  clearSessionCookie,
  createOAuthNonceCookie,
  createOwnerSessionCookie,
  constantTimeEqual,
  getOwnerSession,
  hashOpaqueToken,
  LOCAL_OWNER_EMAIL,
  newOAuthNonce,
  readOAuthNonce,
  revokeOwnerSession,
  storeNewOAuthNonce,
} from './security.js';
import {
  consumeOAuthNonce,
  contentWithPublicAssetUrls,
  readPortfolioContent,
  safeDatabaseErrorCode,
  savePortfolioContent,
} from './content-store.js';
import {
  addKnowledgeFile,
  addKnowledgeNote,
  classifyTrainingFile,
  deleteKnowledgeSource,
  ingestKnowledgeFromStorageKey,
  listKnowledgeSources,
  MAX_TRAINING_FILE_BYTES,
} from './knowledge.js';
import {
  deleteContactMessage,
  getContactDeliveryMode,
  getContactRecipient,
  listContactMessages,
  markContactMessageRead,
} from './contact.js';
import { readAnalyticsSummary } from './analytics.js';
import {
  createSignedStorageUpload,
  getPublicStorageUrl,
  getSupabaseBucket,
  hasSupabaseStorage,
  uploadStorageObject,
} from './supabase-storage.js';

const router = express.Router();
const MAX_PORTRAIT_BYTES = 5 * 1024 * 1024;
const MAX_CV_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

function jsonFailure(response, status, error) {
  return response.status(status).json({ error });
}

function hasOAuthConfiguration() {
  return Boolean(
    process.env.MANUS_PROJECT_ID
      && process.env.MANUS_OAUTH_PORTAL_URL
      && process.env.MANUS_OAUTH_API_URL
      && process.env.PORTFOLIO_ADMIN_EMAIL,
  );
}

function hasLocalPasswordConfiguration() {
  return !hasOAuthConfiguration()
    && !process.env.DATABASE_URL
    && Boolean(process.env.PORTFOLIO_ADMIN_PASSWORD?.trim());
}

function isSecureRequest(request) {
  return Boolean(request.secure || firstForwardedValue(request, 'x-forwarded-proto') === 'https');
}

function firstForwardedValue(request, headerName) {
  const value = request.get(headerName);
  return typeof value === 'string' && value.trim()
    ? value.split(',', 1)[0].trim().toLowerCase()
    : null;
}

function trustedRequestHost(request) {
  return firstForwardedValue(request, 'x-forwarded-host') || request.get('host');
}

function requestHasSameOrigin(request) {
  const origin = request.get('origin');
  const requestHost = trustedRequestHost(request);
  if (!origin || !requestHost) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.host.toLowerCase() !== requestHost.toLowerCase()) return false;
    const forwardedProtocol = firstForwardedValue(request, 'x-forwarded-proto');
    if (forwardedProtocol && parsed.protocol !== `${forwardedProtocol}:`) return false;
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) return false;
    if (request.get('sec-fetch-site') === 'cross-site') return false;
    return true;
  } catch {
    return false;
  }
}

function requireSameOrigin(request, response, next) {
  if (!requestHasSameOrigin(request)) return jsonFailure(response, 403, 'same_origin_required');
  next();
}

async function requireOwner(request, response, next) {
  try {
    if (!await getOwnerSession(request)) return jsonFailure(response, 401, 'owner_login_required');
    next();
  } catch (error) {
    console.error('portfolio_owner_session_check_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'owner_auth_unavailable');
  }
}

function cleanOrigin(value) {
  try {
    const parsed = new URL(value);
    if (parsed.origin !== value || parsed.username || parsed.password) return null;
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function oauthApiEndpoint(method) {
  const base = process.env.MANUS_OAUTH_API_URL?.replace(/\/+$/, '');
  return base ? `${base}/webdev.v1.WebDevAuthPublicService/${method}` : null;
}

async function readJsonResponse(response) {
  const text = await response.text();
  if (!response.ok) return { ok: false };
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? { ok: true, data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

function redirectToAdmin(response, origin, result) {
  return response.redirect(303, `${origin}/admin?login=${encodeURIComponent(result)}`);
}

function callbackFailure(response, reason, status = 400) {
  console.warn('portfolio_oauth_callback_rejected', reason);
  return response.status(status).send(`Owner sign-in could not be completed. Diagnostic code: ${reason}. Please return to the dashboard and try again.`);
}

router.post('/oauth/start', requireSameOrigin, async (request, response) => {
  if (!hasOAuthConfiguration()) return jsonFailure(response, 503, 'owner_login_not_configured');
  const origin = cleanOrigin(request.body?.origin);
  if (!origin || origin !== cleanOrigin(request.get('origin'))) return jsonFailure(response, 400, 'origin_invalid');

  const redirectUri = `${origin}/api/admin/oauth/callback`;
  const nonce = newOAuthNonce();
  const cookie = createOAuthNonceCookie(nonce);
  if (!cookie) return jsonFailure(response, 503, 'owner_login_not_configured');
  try {
    await storeNewOAuthNonce(nonce, redirectUri);
    const state = Buffer.from(JSON.stringify({ redirectUri, nonce }), 'utf8').toString('base64url');
    const portal = process.env.MANUS_OAUTH_PORTAL_URL.replace(/\/+$/, '');
    const authorization = new URL(`${portal}/app-auth`);
    authorization.searchParams.set('appId', process.env.MANUS_PROJECT_ID);
    authorization.searchParams.set('redirectUri', redirectUri);
    authorization.searchParams.set('state', state);
    authorization.searchParams.set('responseType', 'code');
    response.setHeader('Set-Cookie', cookie);
    return response.status(200).json({ authorizationUrl: authorization.toString() });
  } catch (error) {
    console.error('portfolio_oauth_nonce_create_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'owner_auth_unavailable');
  }
});

router.get('/oauth/callback', async (request, response) => {
  const nonceCookie = readOAuthNonce(request);
  response.setHeader('Set-Cookie', clearOAuthNonceCookie());
  if (!nonceCookie) return callbackFailure(response, 'nonce_cookie_missing');
  if (!hasOAuthConfiguration()) return callbackFailure(response, 'oauth_configuration_missing', 503);
  if (typeof request.query.state !== 'string' || typeof request.query.code !== 'string') {
    return callbackFailure(response, 'provider_parameters_missing');
  }

  let state;
  try {
    state = JSON.parse(Buffer.from(request.query.state, 'base64url').toString('utf8'));
  } catch {
    return callbackFailure(response, 'callback_state_malformed');
  }
  if (!state || !constantTimeEqual(state.nonce, nonceCookie) || typeof state.redirectUri !== 'string') {
    return callbackFailure(response, 'callback_state_mismatch');
  }
  let redirect;
  try { redirect = new URL(state.redirectUri); } catch { return callbackFailure(response, 'callback_redirect_invalid'); }
  const callbackHost = trustedRequestHost(request);
  if (redirect.pathname !== '/api/admin/oauth/callback' || redirect.search || redirect.hash
      || cleanOrigin(redirect.origin) !== redirect.origin
      || !callbackHost || redirect.host.toLowerCase() !== callbackHost.toLowerCase()) {
    return callbackFailure(response, 'callback_origin_mismatch');
  }
  try {
    const consumed = await consumeOAuthNonce(hashOpaqueToken(nonceCookie), state.redirectUri);
    if (!consumed) return callbackFailure(response, 'callback_nonce_expired_or_replayed');
  } catch (error) {
    console.error('portfolio_oauth_nonce_consume_failed', safeDatabaseErrorCode(error));
    return response.status(503).send('Owner sign-in is temporarily unavailable. Please return to the dashboard and try again.');
  }

  const exchangeEndpoint = oauthApiEndpoint('ExchangeToken');
  const identityEndpoint = oauthApiEndpoint('GetUserInfo');
  if (!exchangeEndpoint || !identityEndpoint) return redirectToAdmin(response, redirect.origin, 'error');
  try {
    const exchangeResponse = await fetch(exchangeEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: process.env.MANUS_PROJECT_ID,
        grantType: 'authorization_code',
        code: request.query.code,
        redirectUri: state.redirectUri,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const exchange = await readJsonResponse(exchangeResponse);
    if (!exchange.ok || typeof exchange.data.accessToken !== 'string' || !exchange.data.accessToken) {
      return redirectToAdmin(response, redirect.origin, 'error');
    }

    const identityResponse = await fetch(identityEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: exchange.data.accessToken }),
      signal: AbortSignal.timeout(10000),
    });
    const identity = await readJsonResponse(identityResponse);
    const email = typeof identity.data?.email === 'string' ? identity.data.email.trim().toLowerCase() : '';
    const allowedEmail = process.env.PORTFOLIO_ADMIN_EMAIL.trim().toLowerCase();
    if (!identity.ok || !email || email !== allowedEmail) return redirectToAdmin(response, redirect.origin, 'denied');

    const sessionCookie = await createOwnerSessionCookie(email);
    if (!sessionCookie) return redirectToAdmin(response, redirect.origin, 'error');
    response.append('Set-Cookie', sessionCookie);
    return redirectToAdmin(response, redirect.origin, 'success');
  } catch {
    return redirectToAdmin(response, redirect.origin, 'error');
  }
});

router.get('/auth/mode', (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  const mode = hasOAuthConfiguration() ? 'oauth' : (hasLocalPasswordConfiguration() ? 'local' : 'unconfigured');
  return response.status(200).json({ mode });
});

router.post('/auth/login', requireSameOrigin, async (request, response) => {
  if (!hasLocalPasswordConfiguration()) return jsonFailure(response, 503, 'owner_login_not_configured');
  const password = typeof request.body?.password === 'string' ? request.body.password : '';
  const expected = process.env.PORTFOLIO_ADMIN_PASSWORD.trim();
  if (!password || !constantTimeEqual(password, expected)) {
    return jsonFailure(response, 401, 'invalid_credentials');
  }
  try {
    const cookie = await createOwnerSessionCookie(LOCAL_OWNER_EMAIL, { secure: isSecureRequest(request) });
    if (!cookie) return jsonFailure(response, 503, 'owner_auth_unavailable');
    response.setHeader('Set-Cookie', cookie);
    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({ authenticated: true });
  } catch (error) {
    console.error('portfolio_local_login_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'owner_auth_unavailable');
  }
});

router.get('/auth/me', async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    return response.status(200).json({ authenticated: Boolean(await getOwnerSession(request)) });
  } catch (error) {
    console.error('portfolio_owner_session_check_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'owner_auth_unavailable');
  }
});

router.post('/auth/logout', requireOwner, requireSameOrigin, async (request, response) => {
  try {
    await revokeOwnerSession(request);
  } catch (error) {
    console.error('portfolio_owner_session_revoke_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'owner_auth_unavailable');
  }
  response.setHeader('Set-Cookie', clearSessionCookie({ secure: isSecureRequest(request) }));
  response.setHeader('Cache-Control', 'no-store');
  return response.status(200).json({ authenticated: false });
});

router.get('/content', requireOwner, async (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const record = await readPortfolioContent();
    const withUrls = contentWithPublicAssetUrls(record.content);
    return response.status(200).json({
      ...record.content,
      revision: record.revision,
      assetUrls: {
        portraitUrl: withUrls.portraitUrl,
        cvUrl: withUrls.cvUrl,
        projectImageUrls: Object.fromEntries(withUrls.projects.map((p) => [p.id, p.imageUrl])),
      },
    });
  } catch (error) {
    console.error('portfolio_admin_content_read_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'content_store_unavailable');
  }
});

router.post('/content', requireOwner, requireSameOrigin, async (request, response) => {
  if (!request.body || Object.keys(request.body).some((key) => !['content', 'revision'].includes(key))) {
    return jsonFailure(response, 400, 'request_shape_invalid');
  }
  let result;
  try {
    result = await savePortfolioContent(request.body.content, request.body.revision);
  } catch (error) {
    console.error('portfolio_admin_content_write_failed', safeDatabaseErrorCode(error));
    return jsonFailure(response, 503, 'content_store_unavailable');
  }
  if (result.invalid) return response.status(400).json({ error: 'content_invalid', fields: result.errors });
  if (result.conflict) return jsonFailure(response, 409, 'content_revision_conflict');
  const withUrls = contentWithPublicAssetUrls(result.content);
  return response.status(200).json({
    ...result.content,
    revision: result.revision,
    assetUrls: {
      portraitUrl: withUrls.portraitUrl,
      cvUrl: withUrls.cvUrl,
      projectImageUrls: Object.fromEntries(withUrls.projects.map((p) => [p.id, p.imageUrl])),
    },
  });
});

router.get('/analytics', requireOwner, async (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const [analytics, contentRecord, sources] = await Promise.all([
      readAnalyticsSummary(7),
      readPortfolioContent(),
      listKnowledgeSources().catch(() => []),
    ]);
    return response.status(200).json({
      analytics,
      system: {
        storage: hasSupabaseStorage() ? 'supabase' : (process.env.MANUS_API_URL ? 'manus' : 'local'),
        bucket: getSupabaseBucket(),
        database: process.env.DATABASE_URL ? 'mysql' : (hasSupabaseStorage() ? 'supabase-json' : 'local-json'),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        vercel: Boolean(process.env.VERCEL),
        totalKnowledgeChunks: sources.reduce((sum, item) => sum + (Number(item.chunkCount) || 0), 0),
        totalKnowledgeSources: sources.length,
        projectCount: contentRecord.content.projects.length,
      },
    });
  } catch {
    return jsonFailure(response, 503, 'analytics_unavailable');
  }
});

function isImageBytes(type, bytes) {
  if (type === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'image/avif') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(bytes.toString('ascii', 8, 12));
  return false;
}

function isPdfBytes(bytes) {
  return bytes.length >= 5 && bytes.toString('ascii', 0, 5) === '%PDF-';
}

function parseUploadBody(request, response, next) {
  return express.raw({
    type: [...IMAGE_TYPES, 'application/pdf'],
    limit: `${MAX_CV_BYTES}b`,
  })(request, response, (error) => {
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      return jsonFailure(response, 413, 'upload_too_large');
    }
    if (error) return next(error);
    return next();
  });
}

async function presignedPutUrl(key) {
  const apiBase = process.env.MANUS_API_URL?.replace(/\/+$/, '');
  const apiKey = process.env.MANUS_API_KEY;
  if (!apiBase || !apiKey) throw new Error('storage_not_configured');
  const endpoint = new URL(`${apiBase}/v1/storage/presign/put`);
  endpoint.searchParams.set('path', key);
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10000),
  });
  const result = await readJsonResponse(response);
  if (!result.ok || typeof result.data.url !== 'string') throw new Error('storage_presign_failed');
  const upload = new URL(result.data.url);
  if (upload.protocol !== 'https:') throw new Error('storage_presign_failed');
  return upload.toString();
}

router.post('/uploads/presign', requireOwner, requireSameOrigin, async (request, response) => {
  const kind = request.body?.kind;
  const contentType = typeof request.body?.contentType === 'string'
    ? request.body.contentType.split(';', 1)[0].trim().toLowerCase()
    : '';
  const filename = typeof request.body?.filename === 'string' ? request.body.filename : '';
  const size = Number(request.body?.size) || 0;

  if (!['portrait', 'cv', 'project', 'knowledge'].includes(kind)) {
    return jsonFailure(response, 400, 'upload_kind_invalid');
  }

  let extension = '';
  if (kind === 'portrait' || kind === 'project') {
    if (!IMAGE_TYPES.has(contentType)) return jsonFailure(response, 415, `${kind}_type_invalid`);
    if (size > MAX_PORTRAIT_BYTES) return jsonFailure(response, 413, `${kind}_too_large`);
    extension = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
  } else if (kind === 'cv') {
    if (contentType !== 'application/pdf') return jsonFailure(response, 415, 'cv_type_invalid');
    if (size > MAX_CV_BYTES) return jsonFailure(response, 413, 'cv_too_large');
    extension = 'pdf';
  } else {
    const classified = classifyTrainingFile(filename, contentType);
    if (!classified) return jsonFailure(response, 415, 'unsupported_training_file_type');
    if (size > MAX_TRAINING_FILE_BYTES) return jsonFailure(response, 413, 'training_file_too_large');
    extension = classified.ext.replace(/^\./, '');
  }

  if (!hasSupabaseStorage()) {
    return response.status(200).json({
      mode: 'direct',
      uploadUrl: kind === 'knowledge' ? '/api/admin/knowledge/upload' : `/api/admin/uploads/${kind}`,
    });
  }

  const key = `public/portfolio/${kind}/${randomUUID()}.${extension}`;
  try {
    const signed = await createSignedStorageUpload(key);
    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({
      mode: 'supabase-signed',
      ...signed,
    });
  } catch {
    return jsonFailure(response, 502, 'storage_presign_failed');
  }
});

router.post('/uploads/:kind', requireOwner, requireSameOrigin, parseUploadBody, async (request, response) => {
  const kind = request.params.kind;
  if (!['portrait', 'cv', 'project'].includes(kind)) return jsonFailure(response, 400, 'upload_kind_invalid');
  const contentType = request.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  const body = request.body;
  if (!Buffer.isBuffer(body) || body.length === 0) return jsonFailure(response, 400, 'upload_missing');
  if (kind === 'portrait' || kind === 'project') {
    if (!IMAGE_TYPES.has(contentType)) return jsonFailure(response, 415, `${kind}_type_invalid`);
    if (body.length > MAX_PORTRAIT_BYTES) return jsonFailure(response, 413, `${kind}_too_large`);
    if (!isImageBytes(contentType, body)) return jsonFailure(response, 415, `${kind}_content_invalid`);
  } else {
    if (contentType !== 'application/pdf') return jsonFailure(response, 415, 'cv_type_invalid');
    if (body.length > MAX_CV_BYTES) return jsonFailure(response, 413, 'cv_too_large');
    if (!isPdfBytes(body)) return jsonFailure(response, 415, 'cv_content_invalid');
  }

  const extension = contentType === 'image/jpeg' ? 'jpg'
    : contentType === 'image/png' ? 'png'
      : contentType === 'image/webp' ? 'webp'
        : contentType === 'image/avif' ? 'avif' : 'pdf';
  const key = `public/portfolio/${kind}/${randomUUID()}.${extension}`;
  try {
    if (hasSupabaseStorage()) {
      await uploadStorageObject(key, body, contentType);
    } else if (process.env.MANUS_API_URL && process.env.MANUS_API_KEY) {
      const uploadUrl = await presignedPutUrl(key);
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body,
        signal: AbortSignal.timeout(30000),
      });
      if (!uploadResponse.ok) {
        await uploadResponse.text();
        return jsonFailure(response, 502, 'storage_upload_failed');
      }
    } else if (!process.env.DATABASE_URL) {
      await uploadStorageObject(key, body, contentType);
    } else {
      return jsonFailure(response, 502, 'storage_unavailable');
    }
    response.setHeader('Cache-Control', 'no-store');
    return response.status(201).json({ key, url: getPublicStorageUrl(key) });
  } catch {
    return jsonFailure(response, 502, 'storage_unavailable');
  }
});

function decodeHeaderText(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function parseTrainingUploadBody(request, response, next) {
  return express.raw({
    type: '*/*',
    limit: `${MAX_TRAINING_FILE_BYTES}b`,
  })(request, response, (error) => {
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      return jsonFailure(response, 413, 'training_file_too_large');
    }
    if (error) return next(error);
    return next();
  });
}

router.get('/knowledge', requireOwner, async (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const sources = await listKnowledgeSources();
    return response.status(200).json({
      sources,
      status: {
        storage: hasSupabaseStorage() ? 'supabase' : 'local',
        bucket: getSupabaseBucket(),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
    });
  } catch {
    return jsonFailure(response, 503, 'knowledge_store_unavailable');
  }
});

router.post('/knowledge/upload', requireOwner, requireSameOrigin, parseTrainingUploadBody, async (request, response) => {
  const filename = decodeHeaderText(request.get('x-file-name')) || 'training-document';
  const mimeType = decodeHeaderText(request.get('x-file-mime')) || request.get('content-type') || '';
  const title = decodeHeaderText(request.get('x-file-title'));
  const notes = decodeHeaderText(request.get('x-file-notes'));
  try {
    const source = await addKnowledgeFile({
      filename,
      mimeType,
      buffer: request.body,
      title,
      notes,
    });
    response.setHeader('Cache-Control', 'no-store');
    return response.status(201).json({ source });
  } catch (error) {
    const code = error?.message || 'knowledge_upload_failed';
    const status = code === 'unsupported_training_file_type' ? 415
      : code === 'training_file_too_large' ? 413
        : code === 'training_file_empty' ? 400
          : 502;
    return jsonFailure(response, status, code);
  }
});

router.post('/knowledge/ingest-key', requireOwner, requireSameOrigin, async (request, response) => {
  const storageKey = typeof request.body?.key === 'string' ? request.body.key.trim() : '';
  const filename = typeof request.body?.filename === 'string' ? request.body.filename : '';
  const mimeType = typeof request.body?.mimeType === 'string' ? request.body.mimeType : '';
  const title = typeof request.body?.title === 'string' ? request.body.title : '';
  const notes = typeof request.body?.notes === 'string' ? request.body.notes : '';
  try {
    const source = await ingestKnowledgeFromStorageKey({ storageKey, filename, mimeType, title, notes });
    response.setHeader('Cache-Control', 'no-store');
    return response.status(201).json({ source });
  } catch (error) {
    const code = error?.message || 'knowledge_upload_failed';
    const status = code === 'unsupported_training_file_type' ? 415
      : code === 'training_file_too_large' ? 413
        : code === 'training_file_empty' || code === 'knowledge_storage_key_invalid' ? 400
          : 502;
    return jsonFailure(response, status, code);
  }
});

router.post('/knowledge/note', requireOwner, requireSameOrigin, async (request, response) => {
  const title = typeof request.body?.title === 'string' ? request.body.title : '';
  const content = typeof request.body?.content === 'string' ? request.body.content : '';
  try {
    const source = await addKnowledgeNote({ title, content });
    response.setHeader('Cache-Control', 'no-store');
    return response.status(201).json({ source });
  } catch (error) {
    const code = error?.message || 'knowledge_note_invalid';
    return jsonFailure(response, code === 'knowledge_note_invalid' ? 400 : 502, code);
  }
});

router.delete('/knowledge/:id', requireOwner, requireSameOrigin, async (request, response) => {
  const id = request.params.id;
  if (!/^[a-f0-9-]{36}$/.test(id)) return jsonFailure(response, 400, 'knowledge_id_invalid');
  try {
    const deleted = await deleteKnowledgeSource(id);
    if (!deleted) return jsonFailure(response, 404, 'knowledge_source_not_found');
    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({ deleted: true });
  } catch {
    return jsonFailure(response, 502, 'knowledge_delete_failed');
  }
});

router.get('/messages', requireOwner, async (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  try {
    const messages = await listContactMessages();
    return response.status(200).json({
      messages,
      recipient: getContactRecipient(),
      deliveryMode: getContactDeliveryMode(),
    });
  } catch {
    return jsonFailure(response, 503, 'messages_unavailable');
  }
});

router.patch('/messages/:id', requireOwner, requireSameOrigin, async (request, response) => {
  const id = request.params.id;
  if (!/^[a-f0-9-]{36}$/.test(id)) return jsonFailure(response, 400, 'message_id_invalid');
  try {
    const updated = await markContactMessageRead(id, request.body?.read !== false);
    if (!updated) return jsonFailure(response, 404, 'message_not_found');
    return response.status(200).json({ message: updated });
  } catch {
    return jsonFailure(response, 502, 'message_update_failed');
  }
});

router.delete('/messages/:id', requireOwner, requireSameOrigin, async (request, response) => {
  const id = request.params.id;
  if (!/^[a-f0-9-]{36}$/.test(id)) return jsonFailure(response, 400, 'message_id_invalid');
  try {
    const deleted = await deleteContactMessage(id);
    if (!deleted) return jsonFailure(response, 404, 'message_not_found');
    return response.status(200).json({ deleted: true });
  } catch {
    return jsonFailure(response, 502, 'message_delete_failed');
  }
});

export const adminRoutes = router;
export { requestHasSameOrigin };
