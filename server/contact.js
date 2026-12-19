import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { recordAnalyticsEvent } from './analytics.js';
import { hasSupabaseStorage, readStorageObject, uploadStorageObject } from './supabase-storage.js';

export const DEFAULT_CONTACT_RECIPIENT = 'millionwariso83@gmail.com';
const SUPABASE_MESSAGES_KEY = 'portfolio/messages.json';
const LOCAL_MESSAGES_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio', 'messages.json')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local', 'messages.json');

const MAX_MESSAGES_STORED = 500;
const RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const RATE_LIMIT_REQUESTS = 5;
const rateBuckets = new Map();

let messagesLock = Promise.resolve();
let cachedMessages = null;

function withMessagesLock(task) {
  const next = messagesLock.then(task, task);
  messagesLock = next.catch(() => {});
  return next;
}

export function getContactRecipient() {
  return (process.env.CONTACT_RECIPIENT_EMAIL || DEFAULT_CONTACT_RECIPIENT).trim() || DEFAULT_CONTACT_RECIPIENT;
}

export function validateContactSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'contact_request_invalid' };
  const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
  if (honeypot) return { ok: false, error: 'contact_spam_rejected', spam: true };

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (!name || name.length > 120) return { ok: false, error: 'contact_name_invalid' };
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'contact_email_invalid' };
  }
  if (!subject || subject.length > 180) return { ok: false, error: 'contact_subject_invalid' };
  if (!message || message.length > 5000) return { ok: false, error: 'contact_message_invalid' };

  return { ok: true, value: { name, email, subject, message } };
}

async function readMessagesUnlocked() {
  if (cachedMessages) return cachedMessages;
  let loaded = null;
  if (hasSupabaseStorage()) {
    try {
      const object = await readStorageObject(SUPABASE_MESSAGES_KEY);
      if (object?.buffer) loaded = JSON.parse(object.buffer.toString('utf8'));
    } catch {
      loaded = null;
    }
  } else if (fs.existsSync(LOCAL_MESSAGES_PATH)) {
    try {
      loaded = JSON.parse(fs.readFileSync(LOCAL_MESSAGES_PATH, 'utf8'));
    } catch {
      loaded = null;
    }
  }
  cachedMessages = Array.isArray(loaded) ? loaded : [];
  return cachedMessages;
}

async function writeMessagesUnlocked(messages) {
  const trimmed = messages.slice(0, MAX_MESSAGES_STORED);
  const payload = JSON.stringify(trimmed, null, 2);
  if (hasSupabaseStorage()) {
    await uploadStorageObject(SUPABASE_MESSAGES_KEY, Buffer.from(payload, 'utf8'), 'application/json', { upsert: true });
  } else {
    fs.mkdirSync(path.dirname(LOCAL_MESSAGES_PATH), { recursive: true });
    const tmp = `${LOCAL_MESSAGES_PATH}.tmp`;
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, LOCAL_MESSAGES_PATH);
  }
  cachedMessages = trimmed;
  return trimmed;
}

export async function listContactMessages() {
  return withMessagesLock(async () => {
    const items = await readMessagesUnlocked();
    return items.map((item) => ({ ...item }));
  });
}

export async function markContactMessageRead(id, read = true) {
  return withMessagesLock(async () => {
    const items = await readMessagesUnlocked();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return null;
    const updated = [...items];
    updated[index] = { ...updated[index], read: Boolean(read) };
    await writeMessagesUnlocked(updated);
    return updated[index];
  });
}

export async function deleteContactMessage(id) {
  return withMessagesLock(async () => {
    const items = await readMessagesUnlocked();
    const filtered = items.filter((item) => item.id !== id);
    if (filtered.length === items.length) return false;
    await writeMessagesUnlocked(filtered);
    return true;
  });
}

async function sendViaResend({ name, email, subject, message }, recipient) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const from = process.env.RESEND_FROM_EMAIL?.trim() || 'Million Wariso Portfolio <onboarding@resend.dev>';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      reply_to: email,
      subject: `[Portfolio] ${subject}`,
      text: `From: ${name} <${email}>\nSubject: ${subject}\n\n${message}`,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`resend_failed_${response.status}: ${body.slice(0, 120)}`);
  }
  return { channel: 'resend', delivered: true };
}

async function sendViaSmtp({ name, email, subject, message }, recipient) {
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim() || (gmailPass ? 'smtp.gmail.com' : '');
  const smtpUser = (process.env.SMTP_USER?.trim() || (gmailPass ? recipient : ''));
  const smtpPass = (process.env.SMTP_PASS?.trim() || gmailPass);
  if (!smtpHost || !smtpUser || !smtpPass) return null;

  const port = Number(process.env.SMTP_PORT) || 465;
  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port,
    secure: port === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });

  await transporter.sendMail({
    from: `"Portfolio Contact (${name.replace(/"/g, '')})" <${smtpUser}>`,
    to: recipient,
    replyTo: `${name} <${email}>`,
    subject: `[Portfolio] ${subject}`,
    text: `Name: ${name}\nEmail: ${email}\nSubject: ${subject}\n\n${message}`,
  });
  return { channel: 'smtp', delivered: true };
}

async function sendViaFormSubmit({ name, email, subject, message }, recipient, origin) {
  if (process.env.CONTACT_DISABLE_FORMSUBMIT === '1') return null;
  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`;
  const referer = origin && /^https?:\/\//i.test(origin) ? origin : 'https://millionwariso.pro.et';
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Referer: referer,
      Origin: referer,
    },
    body: JSON.stringify({
      name,
      email,
      _replyto: email,
      _subject: `[Portfolio] ${subject}`,
      message,
      _template: 'table',
    }),
    signal: AbortSignal.timeout(12_000),
  });
  const result = await response.json().catch(() => null);
  const ok = response.ok && (result?.success === 'true' || result?.success === true);
  return { channel: 'formsubmit', delivered: ok };
}

export async function deliverContactEmail(payload, { origin = '' } = {}) {
  const recipient = getContactRecipient();
  try {
    const resend = await sendViaResend(payload, recipient);
    if (resend) return resend;
  } catch (error) {
    console.warn('contact_resend_failed', error?.message || 'error');
  }
  try {
    const smtp = await sendViaSmtp(payload, recipient);
    if (smtp) return smtp;
  } catch (error) {
    console.warn('contact_smtp_failed', error?.message || 'error');
  }
  try {
    const formsubmit = await sendViaFormSubmit(payload, recipient, origin);
    if (formsubmit?.delivered) return formsubmit;
    return { channel: 'inbox', delivered: false, pendingActivation: formsubmit?.channel === 'formsubmit' };
  } catch {
    return { channel: 'inbox', delivered: false };
  }
}

export function getContactDeliveryMode() {
  if (process.env.RESEND_API_KEY?.trim()) return 'resend';
  if (process.env.GMAIL_APP_PASSWORD?.trim() || (process.env.SMTP_HOST?.trim() && process.env.SMTP_PASS?.trim())) return 'smtp';
  return 'inbox+formsubmit';
}

function isRateLimited(clientKey, now = Date.now()) {
  if (rateBuckets.size > 2048) {
    for (const [key, bucket] of rateBuckets) {
      if (now - bucket.startedAt >= RATE_LIMIT_WINDOW_MS) rateBuckets.delete(key);
    }
  }
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || now - bucket.startedAt >= RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(clientKey, { startedAt: now, count: 1 });
    return false;
  }
  if (bucket.count >= RATE_LIMIT_REQUESTS) return true;
  bucket.count += 1;
  return false;
}

export function createContactHandler({
  deliverEmail = deliverContactEmail,
  rateLimited = (request) => isRateLimited(request.ip || request.socket?.remoteAddress || 'unknown'),
} = {}) {
  return async (request, response) => {
    const parsed = validateContactSubmission(request.body);
    if (!parsed.ok) {
      if (parsed.spam) return response.status(200).json({ ok: true, id: 'ignored' });
      return response.status(400).json({ error: parsed.error });
    }
    if (rateLimited(request)) {
      return response.status(429).json({ error: 'contact_rate_limited' });
    }

    const origin = request.get('origin') || '';
    const delivery = await deliverEmail(parsed.value, { origin }).catch(() => ({ channel: 'inbox', delivered: false }));
    const record = {
      id: randomUUID(),
      ...parsed.value,
      recipient: getContactRecipient(),
      emailDelivered: Boolean(delivery?.delivered),
      channel: delivery?.channel || 'inbox',
      read: false,
      createdAt: new Date().toISOString(),
    };

    try {
      await withMessagesLock(async () => {
        const current = await readMessagesUnlocked();
        await writeMessagesUnlocked([record, ...current]);
      });
    } catch {
      if (!record.emailDelivered) {
        return response.status(503).json({ error: 'contact_delivery_unavailable' });
      }
    }

    void recordAnalyticsEvent('contact').catch(() => {});
    return response.status(201).json({
      ok: true,
      id: record.id,
      emailDelivered: record.emailDelivered,
      channel: record.channel,
      recipient: record.recipient,
    });
  };
}
