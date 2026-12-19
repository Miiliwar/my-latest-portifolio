import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasSupabaseStorage, readStorageObject, uploadStorageObject } from './supabase-storage.js';

const LOCAL_ANALYTICS_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'million-portfolio', 'analytics.json')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.local', 'analytics.json');
const SUPABASE_ANALYTICS_KEY = 'portfolio/analytics.json';
const MAX_DAILY_DAYS = 30;

let analyticsLock = Promise.resolve();
let cachedAnalytics = null;

function withAnalyticsLock(task) {
  const next = analyticsLock.then(task, task);
  analyticsLock = next.catch(() => {});
  return next;
}

function emptyAnalytics() {
  return {
    totalViews: 0,
    totalChats: 0,
    totalCvDownloads: 0,
    totalProjectClicks: 0,
    totalContacts: 0,
    daily: {},
    projectClicks: {},
    updatedAt: new Date().toISOString(),
  };
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeAnalytics(raw) {
  if (!raw || typeof raw !== 'object') return emptyAnalytics();
  return {
    totalViews: Number(raw.totalViews) || 0,
    totalChats: Number(raw.totalChats) || 0,
    totalCvDownloads: Number(raw.totalCvDownloads) || 0,
    totalProjectClicks: Number(raw.totalProjectClicks) || 0,
    totalContacts: Number(raw.totalContacts) || 0,
    daily: raw.daily && typeof raw.daily === 'object' ? { ...raw.daily } : {},
    projectClicks: raw.projectClicks && typeof raw.projectClicks === 'object' ? { ...raw.projectClicks } : {},
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

async function readStoreUnlocked() {
  if (cachedAnalytics) return cachedAnalytics;
  let loaded = null;
  if (hasSupabaseStorage()) {
    try {
      const object = await readStorageObject(SUPABASE_ANALYTICS_KEY);
      if (object?.buffer) loaded = JSON.parse(object.buffer.toString('utf8'));
    } catch {
      loaded = null;
    }
  } else if (fs.existsSync(LOCAL_ANALYTICS_PATH)) {
    try {
      loaded = JSON.parse(fs.readFileSync(LOCAL_ANALYTICS_PATH, 'utf8'));
    } catch {
      loaded = null;
    }
  }
  cachedAnalytics = normalizeAnalytics(loaded);
  return cachedAnalytics;
}

async function writeStoreUnlocked(data) {
  const keys = Object.keys(data.daily).sort().slice(-MAX_DAILY_DAYS);
  const prunedDaily = {};
  for (const key of keys) prunedDaily[key] = data.daily[key];
  const next = { ...data, daily: prunedDaily, updatedAt: new Date().toISOString() };
  const json = JSON.stringify(next, null, 2);

  if (hasSupabaseStorage()) {
    await uploadStorageObject(SUPABASE_ANALYTICS_KEY, Buffer.from(json, 'utf8'), 'application/json', { upsert: true }).catch(() => {});
  } else {
    fs.mkdirSync(path.dirname(LOCAL_ANALYTICS_PATH), { recursive: true });
    const tmp = `${LOCAL_ANALYTICS_PATH}.tmp`;
    fs.writeFileSync(tmp, json, 'utf8');
    fs.renameSync(tmp, LOCAL_ANALYTICS_PATH);
  }
  cachedAnalytics = next;
  return next;
}

export async function recordAnalyticsEvent(type, projectId = '') {
  if (!['view', 'chat', 'cv', 'project', 'demo', 'contact'].includes(type)) return false;
  return withAnalyticsLock(async () => {
    const data = await readStoreUnlocked();
    const day = todayKey();
    const currentDay = data.daily[day] || { views: 0, chats: 0, cvDownloads: 0, projectClicks: 0, contacts: 0 };

    if (type === 'view') {
      data.totalViews += 1;
      currentDay.views += 1;
    } else if (type === 'chat') {
      data.totalChats += 1;
      currentDay.chats += 1;
    } else if (type === 'cv') {
      data.totalCvDownloads += 1;
      currentDay.cvDownloads += 1;
    } else if (type === 'contact') {
      data.totalContacts = (Number(data.totalContacts) || 0) + 1;
      currentDay.contacts = (Number(currentDay.contacts) || 0) + 1;
    } else if ((type === 'project' || type === 'demo') && /^[a-z0-9-]{1,48}$/.test(projectId)) {
      data.totalProjectClicks += 1;
      currentDay.projectClicks += 1;
      data.projectClicks[projectId] = (Number(data.projectClicks[projectId]) || 0) + 1;
    }

    data.daily[day] = currentDay;
    await writeStoreUnlocked(data);
    return true;
  });
}

export async function readAnalyticsSummary(days = 7) {
  return withAnalyticsLock(async () => {
    const data = await readStoreUnlocked();
    const series = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const entry = data.daily[key] || { views: 0, chats: 0, cvDownloads: 0, projectClicks: 0 };
      series.push({
        date: key,
        label: key.slice(5),
        views: Number(entry.views) || 0,
        chats: Number(entry.chats) || 0,
        cvDownloads: Number(entry.cvDownloads) || 0,
        projectClicks: Number(entry.projectClicks) || 0,
      });
    }
    return {
      totalViews: data.totalViews,
      totalChats: data.totalChats,
      totalCvDownloads: data.totalCvDownloads,
      totalProjectClicks: data.totalProjectClicks,
      totalContacts: Number(data.totalContacts) || 0,
      projectClicks: data.projectClicks,
      series,
      updatedAt: data.updatedAt,
    };
  });
}
