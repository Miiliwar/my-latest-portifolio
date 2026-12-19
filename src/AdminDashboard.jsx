import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from './i18n/LanguageContext.jsx';
import { getEffectiveHeroPortraitUrl } from './data/heroPortrait.js';

const emptyProject = () => ({
  id: '',
  category: 'web',
  name: '',
  status: 'development',
  tags: [],
  tagsText: '',
  demo: '',
  tone: 'green',
  mark: '',
  kind: '',
  description: '',
  imageKey: null,
});

const emptySkill = () => ({
  id: '',
  name: '',
  description: '',
  items: [],
  itemsText: '',
});

const categoryOptions = [
  ['web', 'Web application'],
  ['ai', 'AI application'],
  ['business', 'Business solution'],
  ['dev', 'In development'],
];
const toneOptions = ['violet', 'ochre', 'pink', 'blue', 'green', 'cyan', 'mint'];
const statusOptions = [
  ['live', 'Live'],
  ['development', 'In development'],
  ['concept', 'Initiative / Concept'],
];

function fieldId(value) {
  return String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

function splitUniqueList(value) {
  const seen = new Set();
  const items = [];
  for (const raw of String(value || '').split(/[\n,]/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(trimmed);
  }
  return items;
}

function normalizeDemoUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

function reorderItems(list, fromIndex, toIndex) {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

function formatErrorMessage(result, fallback) {
  if (!result || typeof result !== 'object') return fallback;
  if (result.error === 'content_invalid') {
    const fields = Array.isArray(result.fields) ? result.fields : [];
    if (fields.includes('project_demo_https_url')) return 'Demo URL must be a valid https:// URL.';
    if (fields.includes('project_duplicate_id')) return 'A project with this ID already exists. Choose a unique Project ID.';
    if (fields.includes('project_id')) return 'Project ID must use lowercase letters, numbers, and hyphens.';
    return `Please review the highlighted fields: ${fields.join(', ')}.`;
  }
  const map = {
    portrait_type_invalid: 'Hero image must be JPEG, PNG, WebP, or AVIF.',
    portrait_too_large: 'Hero image exceeds the 5 MB limit.',
    portrait_content_invalid: 'The selected file is not a valid image.',
    project_type_invalid: 'Project image must be JPEG, PNG, WebP, or AVIF.',
    project_too_large: 'Project image exceeds the 5 MB limit.',
    project_content_invalid: 'The selected file is not a valid image.',
    cv_type_invalid: 'CV file must be a PDF.',
    cv_too_large: 'CV file exceeds the 10 MB limit.',
    cv_content_invalid: 'The selected file is not a valid PDF document.',
    unsupported_training_file_type: 'Unsupported file type. Upload PDF, DOCX, DOC, TXT, MD, JSON, XLSX, XLS, CSV, or an image.',
    training_file_too_large: 'Training file exceeds the 15 MB limit.',
    storage_unavailable: 'Cloud storage is not configured on this server. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
    storage_presign_failed: 'Could not prepare upload to Supabase Storage. Verify your Supabase keys.',
    owner_login_required: 'Your session expired. Please sign in again.',
  };
  return map[result.error] || fallback;
}

function NavIcon({ name }) {
  if (name === 'overview') {
    return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="2.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" /><rect x="11.5" y="2.5" width="6" height="4" rx="1.5" stroke="currentColor" strokeWidth="1.5" /><rect x="11.5" y="9.5" width="6" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" /><rect x="2.5" y="11.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" /></svg>;
  }
  if (name === 'projects') {
    return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 5.5A2 2 0 0 1 5 3.5h3.5l1.7 2H15a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9Z" stroke="currentColor" strokeWidth="1.5" /></svg>;
  }
  if (name === 'skills') {
    return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m7 5-4 5 4 5M13 5l4 5-4 5M11 3.5l-2 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (name === 'knowledge') {
    return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3v14M4 7.5 10 3l6 4.5M5 13l5 4 5-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (name === 'messages') {
    return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" /><path d="m3.5 6 6.5 4.8L16.5 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="7" r="3.2" stroke="currentColor" strokeWidth="1.5" /><path d="M4 16.5c1.2-2.7 3.4-4 6-4s4.8 1.3 6 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
}

export default function AdminDashboard() {
  const { t } = useLanguage();
  const [auth, setAuth] = useState('checking');
  const [authMode, setAuthMode] = useState('oauth');
  const [localPassword, setLocalPassword] = useState('');
  const [content, setContent] = useState(null);
  const [assetUrls, setAssetUrls] = useState({ portraitUrl: null, cvUrl: null, projectImageUrls: {} });
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedSkill, setSelectedSkill] = useState('');
  const [projectDraft, setProjectDraft] = useState(emptyProject);
  const [projectIdTouched, setProjectIdTouched] = useState(false);
  const [skillDraft, setSkillDraft] = useState(emptySkill);
  const [skillIdTouched, setSkillIdTouched] = useState(false);
  const [mode, setMode] = useState('edit');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState('info');
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [portraitLoadFailed, setPortraitLoadFailed] = useState(false);

  const [knowledgeSources, setKnowledgeSources] = useState([]);
  const [knowledgeStatus, setKnowledgeStatus] = useState({ storage: 'local', bucket: 'portfolio-assets', geminiConfigured: false });
  const [contactMessages, setContactMessages] = useState([]);
  const [contactMeta, setContactMeta] = useState({ recipient: 'millionwariso83@gmail.com', deliveryMode: 'inbox+formsubmit' });
  const [analyticsData, setAnalyticsData] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [fileTitle, setFileTitle] = useState('');
  const [fileNotes, setFileNotes] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const projectDescription = useMemo(() => t.projects.descriptions || {}, [t]);
  const skillNames = useMemo(() => t.skills.groups || {}, [t]);
  const skillDescriptions = useMemo(() => t.skills.descriptors || {}, [t]);

  const showNotice = (message, tone = 'info') => {
    setNotice(message);
    setNoticeTone(tone);
  };

  useEffect(() => {
    document.title = 'Portfolio settings — Million Wariso';
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = 'noindex, nofollow';
    return () => { if (robots?.parentNode) robots.remove(); };
  }, []);

  const applyServerContentPayload = (data) => {
    const { revision: nextRevision, assetUrls: nextAssetUrls, ...saved } = data;
    setContent(saved);
    setRevision(nextRevision);
    if (nextAssetUrls) setAssetUrls(nextAssetUrls);
    setPortraitLoadFailed(false);
    setSelectedProject((current) => current && saved.projects.some((item) => item.id === current) ? current : saved.projects[0]?.id || '');
    setSelectedSkill((current) => current && saved.skills.some((item) => item.id === current) ? current : saved.skills[0]?.id || '');
  };

  const loadKnowledge = async () => {
    const response = await fetch('/api/admin/knowledge', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json().catch(() => null);
    if (data && Array.isArray(data.sources)) {
      setKnowledgeSources(data.sources);
      if (data.status) setKnowledgeStatus(data.status);
    }
  };

  const loadAnalytics = async () => {
    const response = await fetch('/api/admin/analytics', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json().catch(() => null);
    if (data?.analytics) setAnalyticsData(data.analytics);
    if (data?.system) setSystemStatus(data.system);
  };

  const loadMessages = async () => {
    const response = await fetch('/api/admin/messages', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json().catch(() => null);
    if (Array.isArray(data?.messages)) {
      setContactMessages(data.messages);
      setContactMeta({
        recipient: data.recipient || 'millionwariso83@gmail.com',
        deliveryMode: data.deliveryMode || 'inbox+formsubmit',
      });
    }
  };

  const loadContent = async () => {
    const response = await fetch('/api/admin/content', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error(response.status === 401 ? 'Please sign in again.' : 'The saved content could not be loaded.');
    const data = await response.json();
    applyServerContentPayload(data);
    await Promise.all([loadKnowledge(), loadAnalytics(), loadMessages()]);
  };

  useEffect(() => {
    let current = true;
    fetch('/api/admin/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('The admin API is not running (Vite is serving the static frontend without the Express server). Stop Vite and run "npm run dev" instead.');
        }
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            payload.error === 'owner_auth_unavailable'
              ? 'The portfolio database is unavailable. Check DATABASE_URL and MySQL connectivity.'
              : 'The dashboard could not connect to the portfolio service.',
          );
        }
        return payload;
      })
      .then(async (data) => {
        if (!current) return;
        if (!data.authenticated) {
          const modeResponse = await fetch('/api/admin/auth/mode', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
          const modeData = modeResponse?.ok ? await modeResponse.json().catch(() => null) : null;
          if (current) {
            if (modeData?.mode) setAuthMode(modeData.mode);
            setAuth('logged-out');
          }
          return;
        }
        await loadContent();
        if (current) setAuth('owner');
      })
      .catch((error) => {
        if (current) {
          setAuth('error');
          showNotice(error?.message || 'The dashboard could not connect to the portfolio service.', 'error');
        }
      });
    const params = new URLSearchParams(window.location.search);
    const status = params.get('login');
    if (status === 'continue') {
      window.history.replaceState(null, '', window.location.pathname);
      window.setTimeout(() => { void startLogin(); }, 0);
    } else if (status === 'denied') showNotice('This Manus account does not have owner access.', 'error');
    else if (status === 'error') showNotice('Owner sign-in could not be completed. Please try again.', 'error');
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!content) return;
    if (mode === 'edit' && selectedProject) {
      const current = content.projects.find((item) => item.id === selectedProject);
      if (current) {
        const tags = Array.isArray(current.tags) ? current.tags : [];
        setProjectDraft({
          ...current,
          description: current.description || projectDescription[current.id] || '',
          demo: current.demo || '',
          tags,
          tagsText: tags.join(', '),
          imageKey: current.imageKey || null,
        });
        setProjectIdTouched(true);
      }
    }
  }, [content, selectedProject, mode, projectDescription]);

  useEffect(() => {
    if (!content) return;
    if (mode === 'edit' && selectedSkill) {
      const current = content.skills.find((item) => item.id === selectedSkill);
      if (current) {
        const items = Array.isArray(current.items) ? current.items : [];
        setSkillDraft({
          ...current,
          name: current.name || skillNames[current.id] || '',
          description: current.description || skillDescriptions[current.id] || '',
          items,
          itemsText: items.join('\n'),
        });
        setSkillIdTouched(true);
      }
    }
  }, [content, selectedSkill, mode, skillNames, skillDescriptions]);

  const cleanContentPayload = (raw) => ({
    projects: raw.projects.map(({ number: _number, imageUrl: _imageUrl, tagsText: _tagsText, ...project }) => ({
      ...project,
      imageKey: project.imageKey || null,
    })),
    skills: raw.skills.map(({ itemsText: _itemsText, ...group }) => group),
    portraitKey: raw.portraitKey || null,
    cvKey: raw.cvKey || null,
  });

  const saveContent = async (next, successMessage, { manageBusy = true } = {}) => {
    if (manageBusy) setBusy(true);
    try {
      const response = await fetch('/api/admin/content', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, content: cleanContentPayload(next) }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 409) {
        await loadContent();
        showNotice('Another dashboard session changed the saved content. Latest version reloaded; please try saving again.', 'error');
        return null;
      }
      if (!response.ok) {
        throw new Error(formatErrorMessage(result, 'The change could not be saved.'));
      }
      applyServerContentPayload(result);
      showNotice(successMessage, 'success');
      return result;
    } catch (error) {
      showNotice(error.message || 'The change could not be saved.', 'error');
      return null;
    } finally {
      if (manageBusy) setBusy(false);
    }
  };

  const uploadViaSignedOrDirect = async (kind, file) => {
    const presignRes = await fetch('/api/admin/uploads/presign', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        filename: file.name,
        contentType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : ''),
        size: file.size,
      }),
    });
    const presign = await presignRes.json().catch(() => ({}));
    if (!presignRes.ok) {
      throw new Error(formatErrorMessage(presign, 'Upload validation failed.'));
    }

    if (presign.mode === 'supabase-signed' && presign.signedUrl) {
      const putRes = await fetch(presign.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error('Could not upload file to Supabase Storage.');
      }
      return { key: presign.key, url: presign.url, mode: 'supabase-signed' };
    }

    if (kind === 'knowledge') {
      return { mode: 'direct-knowledge' };
    }

    const directRes = await fetch(presign.uploadUrl || `/api/admin/uploads/${kind}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': file.type || (kind === 'cv' ? 'application/pdf' : 'application/octet-stream') },
      body: file,
    });
    if (directRes.status === 413) {
      throw new Error('File is too large for direct server upload. Connect Supabase Storage for signed uploads up to 15 MB.');
    }
    const directResult = await directRes.json().catch(() => ({}));
    if (!directRes.ok) {
      throw new Error(formatErrorMessage(directResult, 'The file could not be uploaded.'));
    }
    return { key: directResult.key, url: directResult.url, mode: 'direct' };
  };

  const beginNewProject = () => {
    setMode('new');
    setSelectedProject('');
    setProjectDraft(emptyProject());
    setProjectIdTouched(false);
    setSection('projects');
    setSidebarOpen(false);
    showNotice('');
  };

  const submitProject = async (event) => {
    event.preventDefault();
    const cleanedId = fieldId(projectDraft.id || projectDraft.name);
    const cleanedName = projectDraft.name.trim();
    const cleanedMark = projectDraft.mark.trim();
    const cleanedKind = projectDraft.kind.trim();
    const cleanedDesc = projectDraft.description.trim();
    const normalizedDemo = normalizeDemoUrl(projectDraft.demo);
    const cleanedTags = splitUniqueList(projectDraft.tagsText);

    if (!cleanedId || !cleanedName || !cleanedMark || !cleanedKind || !cleanedDesc) {
      showNotice('Please fill in project name, ID, cover mark, type label, and description.', 'error');
      return;
    }
    if (mode === 'new' && content.projects.some((item) => item.id === cleanedId)) {
      showNotice(`Project ID "${cleanedId}" already exists. Change Project ID slightly to make it unique.`, 'error');
      return;
    }
    if (normalizedDemo) {
      try {
        const parsed = new URL(normalizedDemo);
        if (parsed.protocol !== 'https:') throw new Error('https');
      } catch {
        showNotice('Demo URL must be a valid https:// address.', 'error');
        return;
      }
    }

    const draft = {
      id: cleanedId,
      category: projectDraft.category,
      name: cleanedName,
      status: projectDraft.status,
      tags: cleanedTags,
      demo: normalizedDemo,
      tone: projectDraft.tone,
      mark: cleanedMark,
      kind: cleanedKind,
      description: cleanedDesc,
      imageKey: projectDraft.imageKey || null,
    };

    const nextProjects = mode === 'new'
      ? [...content.projects, draft]
      : content.projects.map((item) => item.id === selectedProject ? draft : item);

    const saved = await saveContent(
      { ...content, projects: nextProjects },
      mode === 'new' ? `Added "${draft.name}".` : `Saved "${draft.name}".`,
    );
    if (saved) {
      setSelectedProject(draft.id);
      setMode('edit');
    }
  };

  const deleteProject = async (id, name) => {
    if (content.projects.length <= 1) {
      showNotice('At least one project must remain in the portfolio.', 'error');
      return;
    }
    if (!window.confirm(`Remove "${name}" from your portfolio?`)) return;
    const nextProjects = content.projects.filter((item) => item.id !== id);
    const saved = await saveContent({ ...content, projects: nextProjects }, `Deleted "${name}".`);
    if (saved) {
      setSelectedProject(nextProjects[0]?.id || '');
      setMode('edit');
    }
  };

  const commitProjectOrder = async (fromIndex, toIndex) => {
    if (fromIndex === null || toIndex === null || fromIndex === toIndex) return;
    const reordered = reorderItems(content.projects, fromIndex, toIndex);
    const optimistic = { ...content, projects: reordered };
    setContent(optimistic);
    await saveContent(optimistic, 'Project display order updated.');
  };

  const beginNewSkill = () => {
    setMode('new');
    setSelectedSkill('');
    setSkillDraft(emptySkill());
    setSkillIdTouched(false);
    setSection('skills');
    setSidebarOpen(false);
    showNotice('');
  };

  const submitSkill = async (event) => {
    event.preventDefault();
    const cleanedId = fieldId(skillDraft.id || skillDraft.name);
    const cleanedName = skillDraft.name.trim();
    const cleanedItems = splitUniqueList(skillDraft.itemsText);
    if (!cleanedId || !cleanedName || cleanedItems.length === 0) {
      showNotice('Please enter a skill group name, ID, and at least one skill.', 'error');
      return;
    }
    if (mode === 'new' && content.skills.some((item) => item.id === cleanedId)) {
      showNotice(`Skill group ID "${cleanedId}" already exists.`, 'error');
      return;
    }
    const draft = {
      id: cleanedId,
      name: cleanedName,
      description: skillDraft.description.trim(),
      items: cleanedItems,
    };
    const nextSkills = mode === 'new'
      ? [...content.skills, draft]
      : content.skills.map((item) => item.id === selectedSkill ? draft : item);
    const saved = await saveContent({ ...content, skills: nextSkills }, mode === 'new' ? 'Skill group added.' : 'Skills saved.');
    if (saved) {
      setSelectedSkill(draft.id);
      setMode('edit');
    }
  };

  const deleteSkillGroup = async (id, name) => {
    if (content.skills.length <= 1) {
      showNotice('At least one skill group must remain in the portfolio.', 'error');
      return;
    }
    if (!window.confirm(`Delete skill group "${name}"?`)) return;
    const nextSkills = content.skills.filter((item) => item.id !== id);
    const saved = await saveContent({ ...content, skills: nextSkills }, `Deleted "${name}".`);
    if (saved) {
      setSelectedSkill(nextSkills[0]?.id || '');
      setMode('edit');
    }
  };

  const commitSkillOrder = async (fromIndex, toIndex) => {
    if (fromIndex === null || toIndex === null || fromIndex === toIndex) return;
    const reordered = reorderItems(content.skills, fromIndex, toIndex);
    const optimistic = { ...content, skills: reordered };
    setContent(optimistic);
    await saveContent(optimistic, 'Skill group order updated.');
  };

  const uploadProjectImage = async (file) => {
    if (!file) return;
    setBusy(true);
    showNotice('');
    try {
      const uploaded = await uploadViaSignedOrDirect('project', file);
      setProjectDraft((current) => ({ ...current, imageKey: uploaded.key }));
      if (mode === 'edit' && selectedProject) {
        const nextProjects = content.projects.map((item) => (
          item.id === selectedProject ? { ...item, imageKey: uploaded.key } : item
        ));
        const saved = await saveContent({ ...content, projects: nextProjects }, 'Project cover image uploaded & published!', { manageBusy: false });
        if (saved && uploaded.url) {
          setAssetUrls((prev) => ({
            ...prev,
            projectImageUrls: { ...prev.projectImageUrls, [selectedProject]: uploaded.url },
          }));
        }
      } else {
        setAssetUrls((prev) => ({
          ...prev,
          projectImageUrls: { ...prev.projectImageUrls, __draft: uploaded.url },
        }));
        showNotice('Project cover image uploaded. Fill out the project details and click Add project.', 'success');
      }
    } catch (error) {
      showNotice(error.message || 'The project image could not be uploaded.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const uploadAsset = async (kind, file) => {
    if (!file) return;
    setBusy(true);
    showNotice('');
    try {
      const uploaded = await uploadViaSignedOrDirect(kind, file);
      const property = kind === 'portrait' ? 'portraitKey' : 'cvKey';
      const nextContent = { ...content, [property]: uploaded.key };
      const saved = await saveContent(
        nextContent,
        `${kind === 'portrait' ? 'Hero portrait' : 'Downloadable CV'} uploaded & published!`,
        { manageBusy: false },
      );
      if (saved && uploaded.url) {
        setAssetUrls((prev) => ({
          ...prev,
          [kind === 'portrait' ? 'portraitUrl' : 'cvUrl']: uploaded.url,
        }));
      }
    } catch (error) {
      showNotice(error.message || 'The file could not be uploaded.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const clearProfileAsset = async (kind) => {
    const property = kind === 'portrait' ? 'portraitKey' : 'cvKey';
    const nextContent = { ...content, [property]: null };
    await saveContent(
      nextContent,
      kind === 'portrait' ? 'Reverted to default hero portrait.' : 'CV removed from portfolio.',
    );
  };

  const uploadTrainingFile = async (file) => {
    if (!file) return;
    setBusy(true);
    showNotice('');
    try {
      const prep = await uploadViaSignedOrDirect('knowledge', file);
      let result;
      if (prep.mode === 'supabase-signed') {
        const ingestRes = await fetch('/api/admin/knowledge/ingest-key', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: prep.key,
            filename: file.name,
            mimeType: file.type || '',
            title: fileTitle.trim(),
            notes: fileNotes.trim(),
          }),
        });
        result = await ingestRes.json().catch(() => ({}));
        if (!ingestRes.ok) throw new Error(formatErrorMessage(result, 'The training file could not be indexed.'));
      } else {
        const response = await fetch('/api/admin/knowledge/upload', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            'X-File-Mime': encodeURIComponent(file.type || ''),
            'X-File-Title': encodeURIComponent(fileTitle.trim()),
            'X-File-Notes': encodeURIComponent(fileNotes.trim()),
          },
          body: file,
        });
        result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(formatErrorMessage(result, 'The training file could not be indexed.'));
      }

      setFileTitle('');
      setFileNotes('');
      await Promise.all([loadKnowledge(), loadAnalytics()]);
      showNotice(`Trained "${result.source?.title || file.name}" (${result.source?.chunkCount || 1} chunks).`, 'success');
    } catch (error) {
      showNotice(error.message || 'The training file could not be indexed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitKnowledgeNote = async (event) => {
    event.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim() || busy) return;
    setBusy(true);
    showNotice('');
    try {
      const response = await fetch('/api/admin/knowledge/note', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: noteTitle.trim(), content: noteContent.trim() }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error('The knowledge entry could not be saved.');
      setNoteTitle('');
      setNoteContent('');
      await Promise.all([loadKnowledge(), loadAnalytics()]);
      showNotice(`Saved knowledge note "${result.source?.title || noteTitle.trim()}".`, 'success');
    } catch (error) {
      showNotice(error.message || 'The knowledge entry could not be saved.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeKnowledgeSource = async (id, title) => {
    if (busy) return;
    setBusy(true);
    showNotice('');
    try {
      const response = await fetch(`/api/admin/knowledge/${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error('The knowledge source could not be deleted.');
      await Promise.all([loadKnowledge(), loadAnalytics()]);
      showNotice(`Removed "${title}" from AI training knowledge.`, 'success');
    } catch (error) {
      showNotice(error.message || 'The knowledge source could not be deleted.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleMessageRead = async (id, nextRead) => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/messages/${id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ read: nextRead }),
      });
      if (response.ok) await loadMessages();
    } finally {
      setBusy(false);
    }
  };

  const removeContactMessage = async (id) => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/messages/${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (response.ok) {
        await loadMessages();
        showNotice('Message deleted.', 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const startLogin = async () => {
    if (window.top !== window) {
      let loginWindow = null;
      try {
        loginWindow = window.open(`${window.location.origin}/admin?login=continue`, '_blank');
        if (loginWindow) loginWindow.opener = null;
      } catch {
        loginWindow = null;
      }
      showNotice(loginWindow
        ? 'Sign-in opened in a new tab. Complete it there to manage the portfolio.'
        : 'Your browser blocked the sign-in tab. Allow pop-ups for this site and try again.');
      return;
    }

    setBusy(true);
    showNotice('');
    try {
      const response = await fetch('/api/admin/oauth/start', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: window.location.origin }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.authorizationUrl) throw new Error(result.error === 'owner_login_not_configured' ? 'Owner sign-in is not configured on the server.' : 'Sign-in could not be started.');
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      showNotice(error.message || 'Sign-in could not be started.', 'error');
      setBusy(false);
    }
  };

  const submitLocalLogin = async (event) => {
    event.preventDefault();
    if (!localPassword || busy) return;
    setBusy(true);
    showNotice('');
    try {
      const response = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: localPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result.error === 'invalid_credentials'
            ? 'Incorrect admin password.'
            : 'Local sign-in is not configured on the server.',
        );
      }
      setLocalPassword('');
      await loadContent();
      setAuth('owner');
    } catch (error) {
      showNotice(error.message || 'Sign-in failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } finally {
      setAuth('logged-out');
      setContent(null);
      setBusy(false);
    }
  };

  const updateProject = (key, value) => setProjectDraft((current) => ({ ...current, [key]: value }));
  const updateSkill = (key, value) => setSkillDraft((current) => ({ ...current, [key]: value }));

  const portraitPreviewSrc = portraitLoadFailed
    ? getEffectiveHeroPortraitUrl(null)
    : getEffectiveHeroPortraitUrl(content?.portraitKey ? (assetUrls.portraitUrl || `/manus-storage/${content.portraitKey}`) : null);

  const projectDraftPreviewSrc = projectDraft.imageKey
    ? (mode === 'new'
      ? (assetUrls.projectImageUrls?.__draft || `/manus-storage/${projectDraft.imageKey}`)
      : (assetUrls.projectImageUrls?.[selectedProject] || `/manus-storage/${projectDraft.imageKey}`))
    : (normalizeDemoUrl(projectDraft.demo)
      ? `/api/project-preview?url=${encodeURIComponent(normalizeDemoUrl(projectDraft.demo))}`
      : '');

  const analyticsSeries = analyticsData?.series || [];
  const maxDailyMetric = Math.max(1, ...analyticsSeries.map((day) => Math.max(day.views, day.chats, day.projectClicks)));
  const categoryBreakdown = useMemo(() => {
    if (!content) return [];
    const total = Math.max(1, content.projects.length);
    return categoryOptions.map(([key, label]) => {
      const count = content.projects.filter((p) => p.category === key).length;
      return { key, label, count, pct: Math.round((count / total) * 100) };
    });
  }, [content]);

  const topProjects = useMemo(() => {
    if (!content) return [];
    const clicks = analyticsData?.projectClicks || {};
    return [...content.projects]
      .map((p) => ({ ...p, clicks: Number(clicks[p.id]) || 0 }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 5);
  }, [content, analyticsData]);

  const unreadMessagesCount = contactMessages.filter((m) => !m.read).length;

  const navItems = [
    { id: 'overview', label: 'Analytics & Overview', badge: null },
    { id: 'projects', label: 'Projects', badge: content ? String(content.projects.length) : null },
    { id: 'skills', label: 'Skills', badge: content ? String(content.skills.length) : null },
    { id: 'knowledge', label: 'AI Training', badge: String(knowledgeSources.length) },
    { id: 'messages', label: 'Messages', badge: unreadMessagesCount > 0 ? String(unreadMessagesCount) : String(contactMessages.length) },
    { id: 'assets', label: 'Profile & CV', badge: content?.cvKey ? 'PDF' : null },
  ];

  if (auth !== 'owner' || !content) {
    return <main className="admin-shell">
      <header className="admin-header">
        <a className="brand" href="/" aria-label="Return to Million Wariso portfolio"><img className="brand-logo" src="/brand-logo.png" alt="MW — million.wariso // full-stack · ai engineer" /></a>
      </header>
      <div className="admin-content">
        <div className="admin-heading"><span className="eyebrow"><span className="eyebrow-dot" />OWNER WORKSPACE</span><h1>Portfolio settings</h1><p>Manage projects, analytics, AI training data, and files shown on your public portfolio.</p></div>
        {auth === 'checking' && <div className="admin-panel" role="status">Checking owner session…</div>}
        {auth === 'error' && <div className="admin-panel"><p role="alert">{notice || 'The dashboard could not connect to the portfolio service.'}</p><button className="admin-button admin-button--primary" type="button" onClick={() => window.location.reload()}>Try again</button></div>}
        {auth === 'logged-out' && <section className="admin-login admin-panel" aria-labelledby="admin-login-title">
          <span className="admin-login-mark">MW</span>
          {authMode === 'local' ? <>
            <h2 id="admin-login-title">Owner sign-in</h2>
            <p>Enter the admin password configured in <code>PORTFOLIO_ADMIN_PASSWORD</code>.</p>
            <form className="admin-login-form" onSubmit={submitLocalLogin}>
              <label>Admin password<input type="password" autoComplete="current-password" required value={localPassword} onChange={(event) => setLocalPassword(event.target.value)} /></label>
              <button className="admin-button admin-button--primary" type="submit" disabled={busy || !localPassword}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
          </> : authMode === 'unconfigured' ? <>
            <h2 id="admin-login-title">Sign-in not configured</h2>
            <p>Set <code>PORTFOLIO_ADMIN_PASSWORD</code> in <code>.env</code> (or in Vercel Project Settings → Environment Variables), or configure Manus OAuth on the server.</p>
          </> : <>
            <h2 id="admin-login-title">Sign in with Manus</h2>
            <p>Use the Manus account that owns this portfolio. No separate dashboard password is used.</p>
            <button className="admin-button admin-button--primary" type="button" onClick={startLogin} disabled={busy}>{busy ? 'Connecting…' : 'Continue with Manus'}<span aria-hidden="true">↗</span></button>
          </>}
          {notice && <p className="admin-notice admin-notice--error" role="status">{notice}</p>}
        </section>}
      </div>
    </main>;
  }

  return <div className="admin-shell admin-shell--dashboard">
    <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Dashboard navigation">
      <div className="admin-sidebar-top">
        <a className="brand" href="/" aria-label="Return to Million Wariso portfolio">
          <img className="brand-logo" src="/brand-logo.png" alt="MW — million.wariso // full-stack · ai engineer" />
        </a>
        <button className="admin-sidebar-close" type="button" aria-label="Close sidebar" onClick={() => setSidebarOpen(false)}>×</button>
      </div>

      <span className="micro-label admin-sidebar-label">OWNER WORKSPACE</span>
      <nav className="admin-sidebar-nav">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`admin-nav-item${section === item.id ? ' is-active' : ''}`}
            aria-current={section === item.id ? 'page' : undefined}
            onClick={() => { setSection(item.id); setMode('edit'); setSidebarOpen(false); showNotice(''); }}
          >
            <span className="admin-nav-left"><NavIcon name={item.id} /><span>{item.label}</span></span>
            {item.badge !== null && <span className="admin-nav-badge">{item.badge}</span>}
          </button>
        ))}
      </nav>

      <div className="admin-sidebar-footer">
        <div className="admin-env-status">
          <span className={`admin-status-pill${knowledgeStatus.storage === 'supabase' ? ' is-ready' : ''}`}>
            {knowledgeStatus.storage === 'supabase' ? 'SUPABASE CONNECTED' : 'LOCAL STORAGE ONLY'}
          </span>
          <span className={`admin-status-pill${knowledgeStatus.geminiConfigured ? ' is-ready' : ''}`}>
            {knowledgeStatus.geminiConfigured ? 'GEMINI AI ACTIVE' : 'AI FALLBACK MODE'}
          </span>
        </div>
        <div className="admin-sidebar-links">
          <a className="admin-button admin-button--quiet" href="/" target="_blank" rel="noreferrer">View Portfolio ↗</a>
          <button className="admin-button admin-button--quiet" type="button" onClick={signOut} disabled={busy}>Sign out</button>
        </div>
      </div>
    </aside>

    {sidebarOpen && <div className="admin-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

    <main className="admin-main">
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          <button className="admin-menu-btn" type="button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>☰</button>
          <div>
            <span className="micro-label">PORTFOLIO ADMIN · REVISION #{revision}</span>
            <h1>{navItems.find((i) => i.id === section)?.label || 'Portfolio settings'}</h1>
          </div>
        </div>
        <div className="admin-topbar-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={beginNewProject}>+ New Project</button>
          <a className="admin-button admin-button--primary" href="/" target="_blank" rel="noreferrer">Live Site ↗</a>
        </div>
      </header>

      {systemStatus?.vercel && systemStatus.storage !== 'supabase' && (
        <div className="admin-warning-banner" role="alert">
          <strong>Supabase Storage is not configured in Vercel Environment Variables.</strong> Add <code>SUPABASE_URL</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>, and <code>GEMINI_API_KEY</code> in Vercel → Settings → Environment Variables, then redeploy so uploads, projects, and CV persist across requests.
        </div>
      )}

      {notice && (
        <p className={`admin-notice admin-notice--wide${noticeTone === 'error' ? ' is-error' : ''}`} role="status">
          {notice}
        </p>
      )}

      {section === 'overview' && (
        <section className="admin-overview" aria-label="Portfolio analytics and overview">
          <div className="admin-summary">
            <div className="admin-kpi">
              <span className="micro-label">PORTFOLIO VIEWS</span>
              <span className="admin-summary-number">{analyticsData?.totalViews ?? 0}</span>
              <small>Tracked visitor page loads</small>
            </div>
            <div className="admin-kpi">
              <span className="micro-label">ASK MIILI AI CHATS</span>
              <span className="admin-summary-number">{analyticsData?.totalChats ?? 0}</span>
              <small>{knowledgeSources.length} trained sources · {systemStatus?.totalKnowledgeChunks ?? 0} chunks</small>
            </div>
            <div className="admin-kpi">
              <span className="micro-label">PROJECT CLICKS</span>
              <span className="admin-summary-number">{analyticsData?.totalProjectClicks ?? 0}</span>
              <small>{content.projects.filter((p) => p.status === 'live').length} live · {content.projects.length} total</small>
            </div>
            <div className="admin-kpi">
              <span className="micro-label">CV DOWNLOADS</span>
              <span className="admin-summary-number">{analyticsData?.totalCvDownloads ?? 0}</span>
              <small>{content.cvKey ? 'PDF active & downloadable' : 'No CV uploaded yet'}</small>
            </div>
          </div>

          <div className="admin-analytics-grid">
            <article className="admin-panel admin-chart-card">
              <div className="admin-card-head">
                <div>
                  <span className="micro-label">LAST 7 DAYS</span>
                  <h2>Traffic &amp; AI Activity</h2>
                </div>
                <div className="admin-chart-legend">
                  <span><i className="dot-views" />Views</span>
                  <span><i className="dot-projects" />Projects</span>
                  <span><i className="dot-chats" />AI Chats</span>
                </div>
              </div>
              <div className="admin-bar-chart" role="img" aria-label="7-day portfolio views, project clicks, and AI chats">
                {analyticsSeries.map((day) => (
                  <div className="admin-bar-col" key={day.date} title={`${day.date}: ${day.views} views, ${day.projectClicks} project clicks, ${day.chats} AI chats`}>
                    <div className="admin-bar-group">
                      <span className="admin-bar admin-bar--views" style={{ height: `${Math.max(4, Math.round((day.views / maxDailyMetric) * 100))}%` }} />
                      <span className="admin-bar admin-bar--projects" style={{ height: `${Math.max(4, Math.round((day.projectClicks / maxDailyMetric) * 100))}%` }} />
                      <span className="admin-bar admin-bar--chats" style={{ height: `${Math.max(4, Math.round((day.chats / maxDailyMetric) * 100))}%` }} />
                    </div>
                    <small>{day.label}</small>
                  </div>
                ))}
              </div>
            </article>

            <article className="admin-panel">
              <div className="admin-card-head">
                <div>
                  <span className="micro-label">PORTFOLIO MIX</span>
                  <h2>Projects by Category</h2>
                </div>
              </div>
              <div className="admin-category-bars">
                {categoryBreakdown.map((item) => (
                  <div className="admin-category-row" key={item.key}>
                    <div className="admin-category-meta">
                      <span>{item.label}</span>
                      <strong>{item.count} ({item.pct}%)</strong>
                    </div>
                    <div className="admin-progress-track">
                      <span style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="admin-panel">
              <div className="admin-card-head">
                <div>
                  <span className="micro-label">ENGAGEMENT</span>
                  <h2>Top Projects</h2>
                </div>
                <button type="button" className="admin-link-button" onClick={() => setSection('projects')}>Manage order →</button>
              </div>
              <div className="admin-top-list">
                {topProjects.map((project, index) => (
                  <div className="admin-top-row" key={project.id}>
                    <span className="admin-list-index">{String(index + 1).padStart(2, '0')}</span>
                    <div className="admin-top-info">
                      <strong>{project.name}</strong>
                      <small>{project.category} · {project.status}</small>
                    </div>
                    <span className="admin-draft-badge">{project.clicks} clicks</span>
                  </div>
                ))}
              </div>
            </article>

            <article className="admin-panel">
              <div className="admin-card-head">
                <div>
                  <span className="micro-label">SYSTEM HEALTH</span>
                  <h2>Connected Services</h2>
                </div>
              </div>
              <ul className="admin-health-list">
                <li><span>Storage backend</span><strong>{knowledgeStatus.storage === 'supabase' ? `Supabase (${knowledgeStatus.bucket})` : 'Local disk'}</strong></li>
                <li><span>Content persistence</span><strong>{systemStatus?.database || 'local-json'}</strong></li>
                <li><span>Ask Miili AI engine</span><strong>{knowledgeStatus.geminiConfigured ? 'Gemini RAG Active' : 'Grounded Fallback'}</strong></li>
                <li><span>Total skills listed</span><strong>{content.skills.reduce((sum, g) => sum + g.items.length, 0)} across {content.skills.length} groups</strong></li>
              </ul>
              <div className="admin-quick-actions">
                <button type="button" className="admin-button admin-button--primary" onClick={beginNewProject}>+ Add Project</button>
                <button type="button" className="admin-button admin-button--quiet" onClick={() => setSection('knowledge')}>Train AI</button>
                <button type="button" className="admin-button admin-button--quiet" onClick={() => setSection('assets')}>Upload CV / Photo</button>
              </div>
            </article>
          </div>
        </section>
      )}

      {section === 'projects' && (
        <section className="admin-workspace" aria-labelledby="project-editor-title">
          <aside className="admin-list">
            <div className="admin-list-heading">
              <div><span className="micro-label">DRAG TO REORDER</span><h2>Projects</h2></div>
              <button type="button" className="admin-add" onClick={beginNewProject} aria-label="Add a project" title="Add new project">+</button>
            </div>
            <div className="admin-sortable-list">
              {content.projects.map((project, index) => (
                <div
                  key={project.id}
                  draggable={!busy}
                  onDragStart={(event) => {
                    setDragIndex(index);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', String(index));
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragOverIndex !== index) setDragOverIndex(index);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === index) setDragOverIndex(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = dragIndex !== null ? dragIndex : Number(event.dataTransfer.getData('text/plain'));
                    setDragIndex(null);
                    setDragOverIndex(null);
                    if (Number.isInteger(from)) void commitProjectOrder(from, index);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`admin-sortable-row${dragOverIndex === index ? ' is-drag-over' : ''}${dragIndex === index ? ' is-dragging' : ''}`}
                >
                  <span className="admin-drag-handle" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
                  <button
                    className={`admin-list-item${mode === 'edit' && selectedProject === project.id ? ' is-active' : ''}`}
                    type="button"
                    onClick={() => { setMode('edit'); setSelectedProject(project.id); showNotice(''); }}
                  >
                    <span className="admin-list-index">{String(index + 1).padStart(2, '0')}</span>
                    <span><strong>{project.name}</strong><small>{project.category} · {project.status}</small></span>
                  </button>
                  <div className="admin-reorder-arrows">
                    <button type="button" aria-label={`Move ${project.name} up`} disabled={busy || index === 0} onClick={() => void commitProjectOrder(index, index - 1)}>↑</button>
                    <button type="button" aria-label={`Move ${project.name} down`} disabled={busy || index === content.projects.length - 1} onClick={() => void commitProjectOrder(index, index + 1)}>↓</button>
                  </div>
                </div>
              ))}
            </div>
          </aside>

          <form className="admin-editor" onSubmit={submitProject}>
            <div className="admin-editor-heading">
              <div>
                <span className="micro-label">{mode === 'new' ? 'NEW ENTRY' : `PROJECT / ${projectDraft.id || '—'}`}</span>
                <h2 id="project-editor-title">{mode === 'new' ? 'Add a new project' : 'Edit project'}</h2>
              </div>
              <div className="admin-editor-badges">
                <span className="admin-draft-badge">{mode === 'new' ? 'DRAFT' : 'SAVED'}</span>
                {mode === 'edit' && selectedProject && (
                  <button type="button" className="admin-danger-link" disabled={busy} onClick={() => void deleteProject(selectedProject, projectDraft.name || selectedProject)}>
                    Delete
                  </button>
                )}
              </div>
            </div>

            <div className="admin-field-grid">
              <label>Project name<input required maxLength="120" value={projectDraft.name} onChange={(event) => { const val = event.target.value; setProjectDraft((cur) => ({ ...cur, name: val, id: mode === 'new' && !projectIdTouched ? fieldId(val) : cur.id })); }} /></label>
              <label>Project ID<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="48" value={projectDraft.id} onChange={(event) => { setProjectIdTouched(true); updateProject('id', event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')); }} /><small>Lowercase letters, numbers, and hyphens.</small></label>
              <label>Category<select value={projectDraft.category} onChange={(event) => updateProject('category', event.target.value)}>{categoryOptions.map(([val, label]) => <option key={val} value={val}>{label}</option>)}</select></label>
              <label>Status<select value={projectDraft.status} onChange={(event) => updateProject('status', event.target.value)}>{statusOptions.map(([val, label]) => <option key={val} value={val}>{label}</option>)}</select></label>
              <label>Cover tone<select value={projectDraft.tone} onChange={(event) => updateProject('tone', event.target.value)}>{toneOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Cover mark<input required maxLength="30" placeholder="e.g. OSU, BATU, AI" value={projectDraft.mark} onChange={(event) => updateProject('mark', event.target.value)} /></label>
              <label>Project type label<input required maxLength="60" placeholder="e.g. AI / KNOWLEDGE" value={projectDraft.kind} onChange={(event) => updateProject('kind', event.target.value)} /></label>
              <label>Demo URL<input type="text" placeholder="https://…" value={projectDraft.demo || ''} onChange={(event) => updateProject('demo', event.target.value)} /></label>
            </div>

            <label className="admin-full-field">Description<textarea required rows="4" maxLength="1000" value={projectDraft.description} onChange={(event) => updateProject('description', event.target.value)} /></label>
            <label className="admin-full-field">Technology tags<textarea rows="3" maxLength="1200" placeholder="React, Node.js, MySQL, AI integration" value={projectDraft.tagsText ?? ''} onChange={(event) => updateProject('tagsText', event.target.value)} /><small>Separate tags with commas or new lines; up to 20.</small></label>

            <div className="admin-project-image-box">
              <div>
                <span className="micro-label">PROJECT COVER IMAGE</span>
                <p className="admin-project-image-note">
                  {projectDraft.imageKey
                    ? 'Custom uploaded cover image is active.'
                    : normalizeDemoUrl(projectDraft.demo)
                      ? 'Deployed project: automatically shows a live hero screenshot of the Demo URL (or upload a custom cover image).'
                      : 'Not deployed yet: upload an image for this project (JPEG, PNG, WebP, or AVIF · up to 5 MB).'}
                </p>
                <div className="admin-project-image-actions">
                  <label className="admin-upload-button">
                    {busy ? 'Uploading…' : projectDraft.imageKey ? 'Replace project image' : 'Upload project image'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadProjectImage(file); }} />
                  </label>
                  {projectDraft.imageKey && (
                    <button
                      className="admin-link-button"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        updateProject('imageKey', null);
                        if (mode === 'edit' && selectedProject) {
                          const nextProjects = content.projects.map((item) => (item.id === selectedProject ? { ...item, imageKey: null } : item));
                          void saveContent({ ...content, projects: nextProjects }, 'Removed custom project cover.');
                        }
                      }}
                    >
                      {normalizeDemoUrl(projectDraft.demo) ? 'Use deployed screenshot instead' : 'Remove uploaded image'}
                    </button>
                  )}
                </div>
              </div>
              {projectDraftPreviewSrc && (
                <div className="admin-project-image-preview">
                  <img src={projectDraftPreviewSrc} alt={`${projectDraft.name || 'Project'} cover preview`} />
                </div>
              )}
            </div>

            <div className="admin-form-actions">
              <span>Changes publish immediately to the public portfolio after saving.</span>
              <button className="admin-button admin-button--primary" type="submit" disabled={busy}>
                {busy ? 'Saving…' : mode === 'new' ? 'Add project' : 'Save project'}
              </button>
            </div>
          </form>
        </section>
      )}

      {section === 'skills' && (
        <section className="admin-workspace" aria-labelledby="skill-editor-title">
          <aside className="admin-list">
            <div className="admin-list-heading">
              <div><span className="micro-label">DRAG TO REORDER</span><h2>Skills</h2></div>
              <button type="button" className="admin-add" onClick={beginNewSkill} aria-label="Add a skill group" title="Add new skill group">+</button>
            </div>
            <div className="admin-sortable-list">
              {content.skills.map((group, index) => (
                <div
                  key={group.id}
                  draggable={!busy}
                  onDragStart={(event) => {
                    setDragIndex(index);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', String(index));
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragOverIndex !== index) setDragOverIndex(index);
                  }}
                  onDragLeave={() => { if (dragOverIndex === index) setDragOverIndex(null); }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = dragIndex !== null ? dragIndex : Number(event.dataTransfer.getData('text/plain'));
                    setDragIndex(null);
                    setDragOverIndex(null);
                    if (Number.isInteger(from)) void commitSkillOrder(from, index);
                  }}
                  onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
                  className={`admin-sortable-row${dragOverIndex === index ? ' is-drag-over' : ''}${dragIndex === index ? ' is-dragging' : ''}`}
                >
                  <span className="admin-drag-handle" aria-hidden="true">⋮⋮</span>
                  <button
                    className={`admin-list-item${mode === 'edit' && selectedSkill === group.id ? ' is-active' : ''}`}
                    type="button"
                    onClick={() => { setMode('edit'); setSelectedSkill(group.id); showNotice(''); }}
                  >
                    <span className="admin-list-index">{String(index + 1).padStart(2, '0')}</span>
                    <span><strong>{group.name || skillNames[group.id] || group.id}</strong><small>{group.items.length} skills</small></span>
                  </button>
                  <div className="admin-reorder-arrows">
                    <button type="button" aria-label={`Move ${group.id} up`} disabled={busy || index === 0} onClick={() => void commitSkillOrder(index, index - 1)}>↑</button>
                    <button type="button" aria-label={`Move ${group.id} down`} disabled={busy || index === content.skills.length - 1} onClick={() => void commitSkillOrder(index, index + 1)}>↓</button>
                  </div>
                </div>
              ))}
            </div>
          </aside>

          <form className="admin-editor" onSubmit={submitSkill}>
            <div className="admin-editor-heading">
              <div><span className="micro-label">{mode === 'new' ? 'NEW GROUP' : `SKILLS / ${skillDraft.id || '—'}`}</span><h2 id="skill-editor-title">{mode === 'new' ? 'Add a skill group' : 'Edit skills'}</h2></div>
              <div className="admin-editor-badges">
                <span className="admin-draft-badge">{mode === 'new' ? 'DRAFT' : 'SAVED'}</span>
                {mode === 'edit' && selectedSkill && (
                  <button type="button" className="admin-danger-link" disabled={busy} onClick={() => void deleteSkillGroup(selectedSkill, skillDraft.name || selectedSkill)}>Delete</button>
                )}
              </div>
            </div>
            <div className="admin-field-grid">
              <label>Group name<input required maxLength="80" value={skillDraft.name} onChange={(event) => { const val = event.target.value; setSkillDraft((cur) => ({ ...cur, name: val, id: mode === 'new' && !skillIdTouched ? fieldId(val) : cur.id })); }} /></label>
              <label>Group ID<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="48" value={skillDraft.id} onChange={(event) => { setSkillIdTouched(true); updateSkill('id', event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')); }} /><small>Lowercase letters, numbers, and hyphens.</small></label>
            </div>
            <label className="admin-full-field">Short description<textarea rows="3" maxLength="240" value={skillDraft.description} onChange={(event) => updateSkill('description', event.target.value)} /></label>
            <label className="admin-full-field">Skills<textarea required rows="7" maxLength="2400" value={skillDraft.itemsText ?? ''} onChange={(event) => updateSkill('itemsText', event.target.value)} /><small>One skill per line or comma-separated; up to 40.</small></label>
            <div className="admin-form-actions"><span>Keep each item concise for the public skill list.</span><button className="admin-button admin-button--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : mode === 'new' ? 'Add skill group' : 'Save skills'}</button></div>
          </form>
        </section>
      )}

      {section === 'knowledge' && (
        <section className="admin-assets" aria-labelledby="knowledge-title">
          <div className="admin-assets-intro">
            <div>
              <span className="micro-label">ASK MIILI AI · KNOWLEDGE BASE</span>
              <h2 id="knowledge-title">Train your AI chatbot</h2>
              <p>Upload PDFs, Word docs, spreadsheets (XLSX/CSV), Markdown/text, or images. Files are stored in {knowledgeStatus.storage === 'supabase' ? `Supabase Storage (${knowledgeStatus.bucket})` : 'local storage (add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for Supabase)'}.</p>
            </div>
            <div className="admin-status-badges">
              <span className={`admin-status-pill${knowledgeStatus.storage === 'supabase' ? ' is-ready' : ''}`}>
                {knowledgeStatus.storage === 'supabase' ? 'SUPABASE CONNECTED' : 'LOCAL STORAGE'}
              </span>
              <span className={`admin-status-pill${knowledgeStatus.geminiConfigured ? ' is-ready' : ''}`}>
                {knowledgeStatus.geminiConfigured ? 'GEMINI AI ACTIVE' : 'GROUNDED FALLBACK'}
              </span>
            </div>
          </div>

          <div className="admin-asset-grid">
            <div className="admin-asset-card admin-training-card">
              <span className="micro-label">01 / UPLOAD DOCUMENTS, SHEETS, IMAGES</span>
              <h3>Upload training file</h3>
              <p>Supports PDF, DOCX, DOC, TXT, MD, JSON, XLSX, XLS, CSV, PNG, JPG, WebP (up to 15 MB).</p>
              <label className="admin-training-field">Title (optional)<input type="text" maxLength="140" placeholder="e.g. Resume, Services Pricing, Coffee AI Specs" value={fileTitle} onChange={(event) => setFileTitle(event.target.value)} /></label>
              <label className="admin-training-field">Context / image notes (optional)<textarea rows="3" maxLength="2000" placeholder="Describe an image or add extra context for the AI…" value={fileNotes} onChange={(event) => setFileNotes(event.target.value)} /></label>
              <label className="admin-upload-button">
                {busy ? 'Indexing…' : 'Choose file & train AI'}
                <input type="file" accept=".pdf,.docx,.doc,.txt,.md,.markdown,.json,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.avif" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadTrainingFile(file); }} />
              </label>
            </div>

            <form className="admin-asset-card admin-training-card" onSubmit={submitKnowledgeNote}>
              <span className="micro-label">02 / DIRECT TEXT OR Q&amp;A</span>
              <h3>Add custom text knowledge</h3>
              <p>Add FAQs, bio details, project notes, or instructions directly without uploading a file.</p>
              <label className="admin-training-field">Topic title<input type="text" required maxLength="140" placeholder="e.g. Availability & Freelance Rates" value={noteTitle} onChange={(event) => setNoteTitle(event.target.value)} /></label>
              <label className="admin-training-field">Knowledge content<textarea required rows="4" maxLength="50000" placeholder="Write facts or Q&A pairs for Ask Miili AI…" value={noteContent} onChange={(event) => setNoteContent(event.target.value)} /></label>
              <button className="admin-button admin-button--primary" type="submit" disabled={busy || !noteTitle.trim() || !noteContent.trim()}>{busy ? 'Saving…' : 'Save & train AI'}</button>
            </form>
          </div>

          <div className="admin-knowledge-list">
            <div className="admin-knowledge-head">
              <span className="micro-label">TRAINED SOURCES ({knowledgeSources.length})</span>
            </div>
            {knowledgeSources.length === 0 ? (
              <p className="admin-storage-note">No custom training documents uploaded yet. Ask Miili AI currently answers from your built-in portfolio profile, skills, and projects.</p>
            ) : knowledgeSources.map((source) => (
              <article className="admin-knowledge-item" key={source.id}>
                <div className="admin-knowledge-meta">
                  <span className="admin-draft-badge">{source.kind.toUpperCase()}</span>
                  <div>
                    <strong>{source.title}</strong>
                    <small>
                      {source.filename ? `${source.filename} · ` : ''}
                      {source.chunkCount} chunks · {source.storageBackend === 'supabase' ? 'Supabase' : 'Local'}
                      {!source.hasExtractedText ? ' · Add notes or GEMINI_API_KEY for image OCR' : ''}
                    </small>
                    {source.preview && <p>{source.preview}{source.preview.length >= 220 ? '…' : ''}</p>}
                  </div>
                </div>
                <div className="admin-knowledge-actions">
                  {source.storageUrl && <a className="admin-link-button" href={source.storageUrl} target="_blank" rel="noreferrer">View file</a>}
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => void removeKnowledgeSource(source.id, source.title)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {section === 'messages' && (
        <section className="admin-assets" aria-labelledby="messages-title">
          <div className="admin-assets-intro">
            <div>
              <span className="micro-label">CONTACT INBOX · {contactMeta.recipient}</span>
              <h2 id="messages-title">Visitor Messages</h2>
              <p>
                Every message submitted through your portfolio contact form is saved here and forwarded to <strong>{contactMeta.recipient}</strong>
                {contactMeta.deliveryMode === 'inbox+formsubmit' ? ' (add GMAIL_APP_PASSWORD or RESEND_API_KEY in env for direct SMTP/API email forwarding).' : ` via ${contactMeta.deliveryMode}.`}
              </p>
            </div>
            <span className={`admin-status-pill${contactMessages.length > 0 ? ' is-ready' : ''}`}>
              {unreadMessagesCount > 0 ? `${unreadMessagesCount} UNREAD` : `${contactMessages.length} TOTAL`}
            </span>
          </div>

          <div className="admin-knowledge-list">
            {contactMessages.length === 0 ? (
              <p className="admin-storage-note">No contact messages yet. Submissions from your portfolio Contact section will appear here.</p>
            ) : contactMessages.map((msg) => (
              <article className={`admin-knowledge-item${!msg.read ? ' is-unread' : ''}`} key={msg.id}>
                <div className="admin-knowledge-meta">
                  <span className="admin-draft-badge">{msg.read ? 'READ' : 'NEW'}</span>
                  <div>
                    <strong>{msg.subject} — {msg.name} ({msg.email})</strong>
                    <small>
                      {new Date(msg.createdAt).toLocaleString()} · {msg.emailDelivered ? `Email sent (${msg.channel})` : 'Saved to Inbox'}
                    </small>
                    <p>{msg.message}</p>
                  </div>
                </div>
                <div className="admin-knowledge-actions">
                  <a
                    className="admin-button admin-button--quiet admin-button--compact"
                    href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`}
                  >
                    Reply ↗
                  </a>
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => void toggleMessageRead(msg.id, !msg.read)}>
                    {msg.read ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => void removeContactMessage(msg.id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {section === 'assets' && (
        <section className="admin-assets" aria-labelledby="assets-title">
          <div className="admin-assets-intro">
            <div><span className="micro-label">PUBLIC PROFILE</span><h2 id="assets-title">Hero Portrait &amp; Downloadable CV</h2><p>Uploads save and publish immediately to your live portfolio.</p></div>
            <span className="admin-public-mark">PUBLIC</span>
          </div>
          <div className="admin-asset-grid">
            <article className="admin-asset-card">
              <span className="micro-label">01 / HERO PORTRAIT</span>
              <div className="admin-portrait-preview">
                <img
                  src={portraitPreviewSrc}
                  alt="Current public hero portrait"
                  onError={() => {
                    if (!portraitLoadFailed) {
                      setPortraitLoadFailed(true);
                      showNotice('Saved portrait could not be loaded from storage—showing default portrait instead. Upload a new portrait or verify Supabase credentials.', 'error');
                    }
                  }}
                />
              </div>
              <h3>Hero portrait</h3>
              <p>{content.portraitKey ? 'Custom hero portrait is live.' : 'Using default studio portrait.'} JPEG, PNG, WebP, or AVIF · up to 5 MB.</p>
              <div className="admin-asset-actions">
                <label className="admin-upload-button">
                  {busy ? 'Uploading…' : content.portraitKey ? 'Replace hero image' : 'Upload hero image'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadAsset('portrait', file); }} />
                </label>
                {content.portraitKey && (
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => void clearProfileAsset('portrait')}>
                    Use supplied default portrait
                  </button>
                )}
              </div>
            </article>

            <article className="admin-asset-card">
              <span className="micro-label">02 / CV</span>
              <div className="admin-cv-preview">
                <span aria-hidden="true">PDF</span>
                <strong>{content.cvKey ? 'CV is live & ready' : 'No CV uploaded'}</strong>
              </div>
              <h3>Downloadable CV</h3>
              <p>PDF only · up to 10 MB. Visitors can download this from the hero section.</p>
              <div className="admin-asset-actions">
                <label className="admin-upload-button">
                  {busy ? 'Uploading…' : content.cvKey ? 'Replace CV' : 'Upload CV'}
                  <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadAsset('cv', file); }} />
                </label>
                {content.cvKey && <>
                  <a className="admin-button admin-button--quiet admin-button--compact" href="/api/cv" download="Million-Wariso-CV.pdf">Download CV ↓</a>
                  <a className="admin-link-button" href="/api/cv?inline=1" target="_blank" rel="noreferrer">Preview</a>
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => void clearProfileAsset('cv')}>Remove CV</button>
                </>}
              </div>
            </article>
          </div>
        </section>
      )}
    </main>
  </div>;
}
