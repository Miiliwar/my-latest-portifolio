import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { deleteOwnerSession, findOwnerSession, storeOwnerSession, storeOAuthNonce } from './content-store.js';

const SESSION_COOKIE = 'mw_owner_session';
const NONCE_COOKIE = 'mw_owner_oauth_nonce';
export const LOCAL_OWNER_EMAIL = 'local-owner@localhost';
export const OWNER_SESSION_TTL_SECONDS = 12 * 60 * 60;
export const OAUTH_NONCE_TTL_SECONDS = 5 * 60;

function effectiveAllowlistedEmail() {
  const configured = process.env.PORTFOLIO_ADMIN_EMAIL?.trim().toLowerCase();
  if (configured) return configured;
  if (!process.env.DATABASE_URL && process.env.PORTFOLIO_ADMIN_PASSWORD?.trim()) return LOCAL_OWNER_EMAIL;
  return null;
}

function sessionCookieAttributes(secure) {
  return secure
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
}

export function readCookies(header = '') {
  const cookies = {};
  for (const segment of header.split(';')) {
    const separator = segment.indexOf('=');
    if (separator < 1) continue;
    const name = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();
    if (name && value) cookies[name] = value;
  }
  return cookies;
}

export function hashOpaqueToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function constantTimeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBytes = Buffer.from(left, 'utf8');
  const rightBytes = Buffer.from(right, 'utf8');
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function opaqueTokenFromRequest(request, cookieName) {
  const token = readCookies(request.headers.cookie)[cookieName];
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function isStatelessLocalMode() {
  return !process.env.DATABASE_URL && Boolean(process.env.PORTFOLIO_ADMIN_PASSWORD?.trim());
}

function statelessSigningKey() {
  const secret = process.env.PORTFOLIO_ADMIN_PASSWORD?.trim();
  return secret ? createHash('sha256').update(`mw-local-owner:${secret}`, 'utf8').digest() : null;
}

function createStatelessSessionToken(email, expiresAt) {
  const key = statelessSigningKey();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ email, exp: expiresAt, nonce: randomBytes(12).toString('base64url') }), 'utf8').toString('base64url');
  const sig = createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
  return `mw1.${payload}.${sig}`;
}

function verifyStatelessSessionToken(token, allowlistedEmail) {
  if (typeof token !== 'string' || !token.startsWith('mw1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const key = statelessSigningKey();
  if (!key) return null;
  const expectedSig = createHmac('sha256', key).update(parts[1], 'utf8').digest('base64url');
  if (!constantTimeEqual(parts[2], expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (!parsed || parsed.email !== allowlistedEmail || Number(parsed.exp) <= now) return null;
    return { email: parsed.email, expiresAt: Number(parsed.exp) };
  } catch {
    return null;
  }
}

export async function createOwnerSessionCookie(email = process.env.PORTFOLIO_ADMIN_EMAIL, { secure = true } = {}) {
  if (typeof email !== 'string' || !email.trim()) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const allowlistedEmail = effectiveAllowlistedEmail();
  if (!allowlistedEmail || normalizedEmail !== allowlistedEmail) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + OWNER_SESSION_TTL_SECONDS;
  if (isStatelessLocalMode()) {
    const signedToken = createStatelessSessionToken(normalizedEmail, expiresAt);
    if (!signedToken) return null;
    return `${SESSION_COOKIE}=${signedToken}; ${sessionCookieAttributes(secure)}; Max-Age=${OWNER_SESSION_TTL_SECONDS}`;
  }
  const token = randomBytes(32).toString('base64url');
  await storeOwnerSession(hashOpaqueToken(token), normalizedEmail, expiresAt);
  return `${SESSION_COOKIE}=${token}; ${sessionCookieAttributes(secure)}; Max-Age=${OWNER_SESSION_TTL_SECONDS}`;
}

export async function getOwnerSession(request) {
  const allowlistedEmail = effectiveAllowlistedEmail();
  if (!allowlistedEmail) return null;
  if (isStatelessLocalMode()) {
    const raw = readCookies(request.headers.cookie)[SESSION_COOKIE];
    return verifyStatelessSessionToken(raw, allowlistedEmail);
  }
  const token = opaqueTokenFromRequest(request, SESSION_COOKIE);
  if (!token) return null;
  const stored = await findOwnerSession(hashOpaqueToken(token));
  if (!stored || stored.email !== allowlistedEmail) return null;
  return { email: stored.email, expiresAt: stored.expiresAt };
}

export async function revokeOwnerSession(request) {
  if (isStatelessLocalMode()) return true;
  const token = opaqueTokenFromRequest(request, SESSION_COOKIE);
  return token ? deleteOwnerSession(hashOpaqueToken(token)) : false;
}

export function createOAuthNonceCookie(nonce) {
  if (typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) return null;
  return `${NONCE_COOKIE}=${nonce}; Path=/api/admin/oauth; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${OAUTH_NONCE_TTL_SECONDS}`;
}

export function readOAuthNonce(request) {
  return opaqueTokenFromRequest(request, NONCE_COOKIE);
}

export function clearSessionCookie({ secure = true } = {}) {
  return `${SESSION_COOKIE}=; ${sessionCookieAttributes(secure)}; Max-Age=0`;
}

export function clearOAuthNonceCookie() {
  return `${NONCE_COOKIE}=; Path=/api/admin/oauth; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
}

export function newOAuthNonce() {
  return randomBytes(32).toString('base64url');
}

export async function storeNewOAuthNonce(nonce, redirectUri) {
  const expiresAt = Math.floor(Date.now() / 1000) + OAUTH_NONCE_TTL_SECONDS;
  await storeOAuthNonce(hashOpaqueToken(nonce), redirectUri, expiresAt);
}
