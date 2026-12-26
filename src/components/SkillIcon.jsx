import { useId } from 'react';
import {
  siBootstrap,
  siCss,
  siDocker,
  siExpress,
  siFirebase,
  siGit,
  siGithub,
  siGnubash,
  siGnometerminal,
  siGooglegemini,
  siGraphql,
  siHtml5,
  siJavascript,
  siJsonwebtokens,
  siLinux,
  siMongodb,
  siMysql,
  siNextdotjs,
  siNodedotjs,
  siPhp,
  siPostgresql,
  siPython,
  siReact,
  siSass,
  siSqlite,
  siSupabase,
  siTailwindcss,
  siTypescript,
  siVercel,
} from 'simple-icons';

const BRAND_ICONS = [
  { match: ['html5', 'html'], icon: siHtml5, color: '#E34F26' },
  { match: ['css3', 'css'], icon: siCss, color: '#38BDF8' },
  { match: ['javascript', 'js'], icon: siJavascript, color: '#F7DF1E' },
  { match: ['typescript', 'ts'], icon: siTypescript, color: '#3178C6' },
  { match: ['react'], icon: siReact, color: '#61DAFB' },
  { match: ['next.js', 'nextjs'], icon: siNextdotjs, color: '#FFFFFF' },
  { match: ['bootstrap'], icon: siBootstrap, color: '#9D78E8' },
  { match: ['sass', 'scss'], icon: siSass, color: '#CC6699' },
  { match: ['tailwind css', 'tailwind'], icon: siTailwindcss, color: '#06B6D4' },
  { match: ['node.js', 'nodejs'], icon: siNodedotjs, color: '#68B84E' },
  { match: ['express.js', 'express'], icon: siExpress, color: '#F4F4F5' },
  { match: ['authentication (jwt)', 'jwt'], icon: siJsonwebtokens, color: '#FB015B' },
  { match: ['mysql'], icon: siMysql, color: '#58A6D8' },
  { match: ['postgresql', 'postgres'], icon: siPostgresql, color: '#6088F5' },
  { match: ['supabase'], icon: siSupabase, color: '#3FCF8E' },
  { match: ['firebase'], icon: siFirebase, color: '#FFA611' },
  { match: ['mongodb'], icon: siMongodb, color: '#47A248' },
  { match: ['sqlite'], icon: siSqlite, color: '#60A5FA' },
  { match: ['php'], icon: siPhp, color: '#8892BE' },
  { match: ['python'], icon: siPython, color: '#3776AB' },
  { match: ['graphql'], icon: siGraphql, color: '#E10098' },
  { match: ['gemini api', 'gemini'], icon: siGooglegemini, color: '#9F8FEF' },
  { match: ['github'], icon: siGithub, color: '#F4F4F5' },
  { match: ['git'], icon: siGit, color: '#F05032' },
  { match: ['bash'], icon: siGnubash, color: '#68D33B' },
  { match: ['terminal'], icon: siGnometerminal, color: '#34D399' },
  { match: ['linux'], icon: siLinux, color: '#FCC624' },
  { match: ['docker'], icon: siDocker, color: '#2496ED' },
  { match: ['vercel'], icon: siVercel, color: '#FFFFFF' },
];

function findBrandIcon(normalized) {
  for (const entry of BRAND_ICONS) {
    if (entry.match.some((key) => normalized === key || normalized.includes(key))) {
      return entry;
    }
  }
  return null;
}

function ConceptSvg({ kind, gradientId }) {
  if (kind === 'vscode') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M17.5 2.5 9.2 10.2 4.6 6.7 2.8 7.6v8.8l1.8.9 4.6-3.5 8.3 7.7L21.5 19.6V4.4L17.5 2.5Z"
          fill="#1F9CF0"
        />
        <path d="M17.5 2.5v19l4-1.9V4.4l-4-1.9Z" fill="#0065A9" />
      </svg>
    );
  }
  if (kind === 'lovable') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF6B6B" />
            <stop offset="50%" stopColor="#EC4899" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
        </defs>
        <path
          d="M12 20.5s-7.5-4.7-9.2-9.2C1.6 8.1 3.7 4.5 7.2 4.5c2 0 3.7 1.1 4.8 2.6 1.1-1.5 2.8-2.6 4.8-2.6 3.5 0 5.6 3.6 4.4 6.8-1.7 4.5-9.2 9.2-9.2 9.2Z"
          fill={`url(#${gradientId})`}
        />
      </svg>
    );
  }
  if (kind === 'responsive') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="4" width="14" height="10" rx="2" />
        <path d="M6.5 18h6M9.5 14v4" />
        <rect x="16" y="9" width="5.5" height="10.5" rx="1.2" fill="#09090b" stroke="#34D399" />
      </svg>
    );
  }
  if (kind === 'api') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 7 3 12l5 5M16 7l5 5-5 5M13.5 5l-3 14" />
      </svg>
    );
  }
  if (kind === 'http') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#60A5FA" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3.5 9h17M3.5 15h17M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
      </svg>
    );
  }
  if (kind === 'sql') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="12" cy="6" rx="7.5" ry="3" />
        <path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" />
        <path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
      </svg>
    );
  }
  if (kind === 'schema') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3.5" width="7" height="5" rx="1.2" />
        <rect x="14" y="3.5" width="7" height="5" rx="1.2" />
        <rect x="8.5" y="15.5" width="7" height="5" rx="1.2" />
        <path d="M6.5 8.5v3.5h11V8.5M12 12v3.5" />
      </svg>
    );
  }
  if (kind === 'rag') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 3.5H6.5A2 2 0 0 0 4.5 5.5v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9l-5.5-5.5Z" />
        <path d="M14 3.5V9h5.5M8.5 13.5h7M8.5 17h4.5" />
      </svg>
    );
  }
  if (kind === 'embeddings') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6" cy="7" r="2.2" />
        <circle cx="18" cy="7" r="2.2" />
        <circle cx="12" cy="18" r="2.2" />
        <circle cx="12" cy="11" r="2" fill="#34D399" stroke="none" />
        <path d="M8 8.2 10.5 10M16 8.2 13.5 10M12 13v2.8" />
      </svg>
    );
  }
  if (kind === 'search') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m15.5 15.5 4.5 4.5M10.5 7.5v6M7.5 10.5h6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" />
      <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
    </svg>
  );
}

/** Render the official brand or domain vector icon for a skill label. */
export default function SkillIcon({ name }) {
  const gradientId = useId();
  const normalized = String(name || '').trim().toLowerCase();

  let customKind = '';
  if (normalized === 'vs code' || normalized.includes('visual studio code')) customKind = 'vscode';
  else if (normalized.includes('lovable')) customKind = 'lovable';
  else if (normalized.includes('responsive')) customKind = 'responsive';
  else if (normalized.includes('rest api')) customKind = 'api';
  else if (normalized === 'http' || normalized.startsWith('http ')) customKind = 'http';
  else if (normalized === 'sql') customKind = 'sql';
  else if (normalized.includes('database design')) customKind = 'schema';
  else if (normalized.includes('rag')) customKind = 'rag';
  else if (normalized.includes('embedding')) customKind = 'embeddings';
  else if (normalized.includes('semantic search')) customKind = 'search';
  else if (normalized.includes('ai integration')) customKind = 'ai';

  const brand = customKind ? null : findBrandIcon(normalized);

  return (
    <span className="skill-tag-icon" aria-hidden="true">
      {brand ? (
        <svg viewBox="0 0 24 24" fill={brand.color} role="presentation">
          <path d={brand.icon.path} />
        </svg>
      ) : (
        <ConceptSvg kind={customKind || 'ai'} gradientId={gradientId} />
      )}
    </span>
  );
}
