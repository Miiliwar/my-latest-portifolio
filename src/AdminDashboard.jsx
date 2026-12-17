import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from './i18n/LanguageContext.jsx';
import { getEffectiveHeroPortraitUrl } from './data/heroPortrait.js';

const emptyProject = () => ({ id: '', category: 'web', name: '', status: 'development', tags: [], demo: null, tone: 'green', mark: '', kind: '', description: '', imageKey: null });
const emptySkill = () => ({ id: '', name: '', description: '', items: [] });
const categoryOptions = ['web', 'ai', 'business', 'dev'];
const toneOptions = ['violet', 'ochre', 'pink', 'blue', 'green', 'cyan', 'mint'];
const statusOptions = ['live', 'development', 'concept'];

function fieldId(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function splitList(value) {
  return value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
}

function assetUrl(key) {
  return key ? `/manus-storage/${key}` : '';
}

export default function AdminDashboard() {
  const { t } = useLanguage();
  const [auth, setAuth] = useState('checking');
  const [authMode, setAuthMode] = useState('oauth');
  const [localPassword, setLocalPassword] = useState('');
  const [content, setContent] = useState(null);
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState('projects');
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedSkill, setSelectedSkill] = useState('');
  const [projectDraft, setProjectDraft] = useState(emptyProject);
  const [skillDraft, setSkillDraft] = useState(emptySkill);
  const [mode, setMode] = useState('edit');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [knowledgeSources, setKnowledgeSources] = useState([]);
  const [knowledgeStatus, setKnowledgeStatus] = useState({ storage: 'local', bucket: 'portfolio-assets', geminiConfigured: false });
  const [fileTitle, setFileTitle] = useState('');
  const [fileNotes, setFileNotes] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const projectDescription = useMemo(() => t.projects.descriptions || {}, [t]);
  const skillNames = useMemo(() => t.skills.groups || {}, [t]);
  const skillDescriptions = useMemo(() => t.skills.descriptors || {}, [t]);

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

  const loadKnowledge = async () => {
    const response = await fetch('/api/admin/knowledge', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json().catch(() => null);
    if (data && Array.isArray(data.sources)) {
      setKnowledgeSources(data.sources);
      if (data.status) setKnowledgeStatus(data.status);
    }
  };

  const loadContent = async () => {
    const response = await fetch('/api/admin/content', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error(response.status === 401 ? 'Please sign in again.' : 'The saved content could not be loaded.');
    const data = await response.json();
    const { revision: nextRevision, ...saved } = data;
    setContent(saved);
    setRevision(nextRevision);
    setSelectedProject((current) => current && saved.projects.some((item) => item.id === current) ? current : saved.projects[0]?.id || '');
    setSelectedSkill((current) => current && saved.skills.some((item) => item.id === current) ? current : saved.skills[0]?.id || '');
    await loadKnowledge();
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
          setNotice(error?.message || 'The dashboard could not connect to the portfolio service.');
        }
      });
    const params = new URLSearchParams(window.location.search);
    const status = params.get('login');
    if (status === 'continue') {
      window.history.replaceState(null, '', window.location.pathname);
      window.setTimeout(() => { void startLogin(); }, 0);
    } else if (status === 'denied') setNotice('This Manus account does not have owner access.');
    else if (status === 'error') setNotice('Owner sign-in could not be completed. Please try again.');
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!content) return;
    if (mode === 'edit' && selectedProject) {
      const current = content.projects.find((item) => item.id === selectedProject);
      if (current) setProjectDraft({ ...current, description: current.description || projectDescription[current.id] || '', tags: [...current.tags], imageKey: current.imageKey || null });
    }
  }, [content, selectedProject, mode, projectDescription]);

  useEffect(() => {
    if (!content) return;
    if (mode === 'edit' && selectedSkill) {
      const current = content.skills.find((item) => item.id === selectedSkill);
      if (current) setSkillDraft({ ...current, name: current.name || skillNames[current.id] || '', description: current.description || skillDescriptions[current.id] || '', items: [...current.items] });
    }
  }, [content, selectedSkill, mode, skillNames, skillDescriptions]);

  const saveContent = async (next, successMessage) => {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, content: next }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 409) {
        await loadContent();
        setNotice('Another dashboard session changed the saved content. Latest version reloaded; review it before saving again.');
        return false;
      }
      if (!response.ok) throw new Error(result.error === 'content_invalid' ? `Please review the fields: ${(result.fields || []).join(', ')}.` : 'The change could not be saved.');
      const { revision: nextRevision, ...saved } = result;
      setRevision(nextRevision);
      setContent(saved);
      setNotice(successMessage);
      return true;
    } catch (error) {
      setNotice(error.message || 'The change could not be saved.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const beginNewProject = () => {
    setMode('new');
    setSelectedProject('');
    setProjectDraft(emptyProject());
    setSection('projects');
    setNotice('');
  };

  const submitProject = async (event) => {
    event.preventDefault();
    const draft = { ...projectDraft, id: fieldId(projectDraft.id), tags: Array.isArray(projectDraft.tags) ? projectDraft.tags : splitList(projectDraft.tagsText || ''), demo: projectDraft.demo?.trim() || null, imageKey: projectDraft.imageKey || null };
    const nextProjects = mode === 'new'
      ? [...content.projects, draft]
      : content.projects.map((item) => item.id === selectedProject ? draft : item);
    const saved = await saveContent({ ...content, projects: nextProjects }, mode === 'new' ? 'Project added.' : 'Project saved.');
    if (saved) {
      setSelectedProject(draft.id);
      setMode('edit');
    }
  };

  const beginNewSkill = () => {
    setMode('new');
    setSelectedSkill('');
    setSkillDraft(emptySkill());
    setSection('skills');
    setNotice('');
  };

  const submitSkill = async (event) => {
    event.preventDefault();
    const draft = { ...skillDraft, id: fieldId(skillDraft.id), items: Array.isArray(skillDraft.items) ? skillDraft.items : splitList(skillDraft.itemsText || '') };
    const nextSkills = mode === 'new'
      ? [...content.skills, draft]
      : content.skills.map((item) => item.id === selectedSkill ? draft : item);
    const saved = await saveContent({ ...content, skills: nextSkills }, mode === 'new' ? 'Skill group added.' : 'Skills saved.');
    if (saved) {
      setSelectedSkill(draft.id);
      setMode('edit');
    }
  };

  const uploadProjectImage = async (file) => {
    if (!file) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/admin/uploads/project', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The project image could not be uploaded.');
      updateProject('imageKey', result.key);
      setNotice('Project cover image uploaded. Click Save project below to publish it.');
    } catch (error) {
      setNotice(error.message || 'The project image could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  const uploadAsset = async (kind, file) => {
    if (!file) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/admin/uploads/${kind}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The file could not be uploaded.');
      const property = kind === 'portrait' ? 'portraitKey' : 'cvKey';
      setContent((current) => ({ ...current, [property]: result.key }));
      setNotice(`${kind === 'portrait' ? 'Portrait' : 'CV'} uploaded. Save changes below to publish it.`);
    } catch (error) {
      setNotice(error.message || 'The file could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  const uploadTrainingFile = async (file) => {
    if (!file) return;
    setBusy(true);
    setNotice('');
    try {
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
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result.error === 'unsupported_training_file_type'
            ? 'Unsupported file type. Upload PDF, DOCX/DOC, TXT/MD/JSON, XLSX/XLS/CSV, or PNG/JPG/WebP.'
            : result.error === 'training_file_too_large'
              ? 'File exceeds the 15 MB training upload limit.'
              : 'The training file could not be indexed.',
        );
      }
      setFileTitle('');
      setFileNotes('');
      await loadKnowledge();
      setNotice(`Trained "${result.source?.title || file.name}" (${result.source?.chunkCount || 1} chunks).`);
    } catch (error) {
      setNotice(error.message || 'The training file could not be indexed.');
    } finally {
      setBusy(false);
    }
  };

  const submitKnowledgeNote = async (event) => {
    event.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim() || busy) return;
    setBusy(true);
    setNotice('');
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
      await loadKnowledge();
      setNotice(`Saved knowledge note "${result.source?.title || noteTitle.trim()}".`);
    } catch (error) {
      setNotice(error.message || 'The knowledge entry could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const removeKnowledgeSource = async (id, title) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/admin/knowledge/${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error('The knowledge source could not be deleted.');
      await loadKnowledge();
      setNotice(`Removed "${title}" from AI training knowledge.`);
    } catch (error) {
      setNotice(error.message || 'The knowledge source could not be deleted.');
    } finally {
      setBusy(false);
    }
  };

  const saveAssets = async () => saveContent(content, 'Profile assets saved.');

  const startLogin = async () => {
    if (window.top !== window) {
      let loginWindow = null;
      try {
        loginWindow = window.open(`${window.location.origin}/admin?login=continue`, '_blank');
        if (loginWindow) loginWindow.opener = null;
      } catch {
        loginWindow = null;
      }
      setNotice(loginWindow
        ? 'Sign-in opened in a new tab. Complete it there to manage the portfolio.'
        : 'Your browser blocked the sign-in tab. Allow pop-ups for this site and try again.');
      return;
    }

    setBusy(true);
    setNotice('');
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
      setNotice(error.message || 'Sign-in could not be started.');
      setBusy(false);
    }
  };

  const submitLocalLogin = async (event) => {
    event.preventDefault();
    if (!localPassword || busy) return;
    setBusy(true);
    setNotice('');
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
      setNotice(error.message || 'Sign-in failed.');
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

  return <main className="admin-shell">
    <header className="admin-header">
      <a className="brand" href="/" aria-label="Return to Million Wariso portfolio"><img className="brand-logo" src="/brand-logo.png" alt="MW — million.wariso // full-stack · ai engineer" /></a>
      {auth === 'owner' && <button className="admin-button admin-button--quiet" type="button" onClick={signOut} disabled={busy}>Sign out</button>}
    </header>
    <div className="admin-content">
      <div className="admin-heading"><span className="eyebrow"><span className="eyebrow-dot" />OWNER WORKSPACE</span><h1>Portfolio settings</h1><p>Manage the selected projects, skills, and files shown on your public portfolio.</p></div>

      {auth === 'checking' && <div className="admin-panel" role="status">Checking owner session…</div>}
      {auth === 'error' && <div className="admin-panel"><p role="alert">{notice || 'The dashboard could not connect to the portfolio service.'}</p><button className="admin-button admin-button--primary" type="button" onClick={() => window.location.reload()}>Try again</button></div>}
      {auth === 'logged-out' && <section className="admin-login admin-panel" aria-labelledby="admin-login-title">
        <span className="admin-login-mark">MW</span>
        {authMode === 'local' ? <>
          <h2 id="admin-login-title">Local owner sign-in</h2>
          <p>Enter the password configured in <code>PORTFOLIO_ADMIN_PASSWORD</code> in your local <code>.env</code> file.</p>
          <form className="admin-login-form" onSubmit={submitLocalLogin}>
            <label>Admin password<input type="password" autoComplete="current-password" required value={localPassword} onChange={(event) => setLocalPassword(event.target.value)} /></label>
            <button className="admin-button admin-button--primary" type="submit" disabled={busy || !localPassword}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
        </> : authMode === 'unconfigured' ? <>
          <h2 id="admin-login-title">Sign-in not configured</h2>
          <p>Set <code>PORTFOLIO_ADMIN_PASSWORD</code> in <code>.env</code> (or in your Vercel Project Settings → Environment Variables), or configure Manus OAuth environment variables on the server.</p>
        </> : <>
          <h2 id="admin-login-title">Sign in with Manus</h2>
          <p>Use the Manus account that owns this portfolio. No separate dashboard password is used.</p>
          <button className="admin-button admin-button--primary" type="button" onClick={startLogin} disabled={busy}>{busy ? 'Connecting…' : 'Continue with Manus'}<span aria-hidden="true">↗</span></button>
        </>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
      </section>}

      {auth === 'owner' && content && <>
        <div className="admin-summary"><div><span className="admin-summary-number">{String(content.projects.length).padStart(2, '0')}</span><span>projects</span></div><div><span className="admin-summary-number">{String(content.skills.length).padStart(2, '0')}</span><span>skill groups</span></div><div><span className="admin-summary-number">{String(knowledgeSources.length).padStart(2, '0')}</span><span>AI sources</span></div><div><span className="admin-summary-number">{content.cvKey ? '01' : '00'}</span><span>CV</span></div></div>
        <nav className="admin-tabs" aria-label="Dashboard sections">{[['projects', 'Projects'], ['skills', 'Skills'], ['knowledge', 'AI Training'], ['assets', 'Profile files']].map(([key, label]) => <button type="button" key={key} className={section === key ? 'is-active' : ''} aria-current={section === key ? 'page' : undefined} onClick={() => { setSection(key); setMode('edit'); setNotice(''); }}>{label}</button>)}</nav>
        {notice && <p className="admin-notice admin-notice--wide" role="status">{notice}</p>}

        {section === 'projects' && <section className="admin-workspace" aria-labelledby="project-editor-title">
          <aside className="admin-list"><div className="admin-list-heading"><div><span className="micro-label">PORTFOLIO</span><h2>Projects</h2></div><button type="button" className="admin-add" onClick={beginNewProject} aria-label="Add a project">+</button></div>
            {content.projects.map((project) => <button key={project.id} className={`admin-list-item${mode === 'edit' && selectedProject === project.id ? ' is-active' : ''}`} type="button" onClick={() => { setMode('edit'); setSelectedProject(project.id); setNotice(''); }}><span className="admin-list-index">{project.number || String(content.projects.indexOf(project) + 1).padStart(2, '0')}</span><span><strong>{project.name}</strong><small>{project.category} · {project.status}</small></span></button>)}
          </aside>
          <form className="admin-editor" onSubmit={submitProject}>
            <div className="admin-editor-heading"><div><span className="micro-label">{mode === 'new' ? 'NEW ENTRY' : `PROJECT / ${projectDraft.id || '—'}`}</span><h2 id="project-editor-title">{mode === 'new' ? 'Add a project' : 'Edit project'}</h2></div><span className="admin-draft-badge">{mode === 'new' ? 'DRAFT' : 'SAVED'}</span></div>
            <div className="admin-field-grid">
              <label>Project name<input required maxLength="120" value={projectDraft.name} onChange={(event) => { updateProject('name', event.target.value); if (mode === 'new' && !projectDraft.id) updateProject('id', fieldId(event.target.value)); }} /></label>
              <label>Project ID<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="48" value={projectDraft.id} onChange={(event) => updateProject('id', event.target.value)} /><small>Lowercase letters, numbers, and hyphens.</small></label>
              <label>Category<select value={projectDraft.category} onChange={(event) => updateProject('category', event.target.value)}>{categoryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Status<select value={projectDraft.status} onChange={(event) => updateProject('status', event.target.value)}>{statusOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Cover tone<select value={projectDraft.tone} onChange={(event) => updateProject('tone', event.target.value)}>{toneOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Cover mark<input required maxLength="30" value={projectDraft.mark} onChange={(event) => updateProject('mark', event.target.value)} /></label>
              <label>Project type label<input required maxLength="60" value={projectDraft.kind} onChange={(event) => updateProject('kind', event.target.value)} /></label>
              <label>Demo URL<input type="url" placeholder="https://…" value={projectDraft.demo || ''} onChange={(event) => updateProject('demo', event.target.value)} /></label>
            </div>
            <label className="admin-full-field">Description<textarea required rows="4" maxLength="1000" value={projectDraft.description} onChange={(event) => updateProject('description', event.target.value)} /></label>
            <label className="admin-full-field">Technology tags<textarea rows="3" maxLength="1200" value={Array.isArray(projectDraft.tags) ? projectDraft.tags.join(', ') : projectDraft.tagsText || ''} onChange={(event) => updateProject('tags', splitList(event.target.value))} /><small>Separate tags with commas or new lines; up to 20.</small></label>
            <div className="admin-project-image-box">
              <div>
                <span className="micro-label">PROJECT COVER IMAGE</span>
                <p className="admin-project-image-note">
                  {projectDraft.imageKey
                    ? 'Custom uploaded image is selected. Save project to publish.'
                    : projectDraft.demo?.trim()
                      ? 'Deployed project: automatically shows a live hero screenshot of the Demo URL (or upload a custom image to override).'
                      : 'Not deployed yet: upload a screenshot or preview image for this project (JPEG, PNG, WebP, or AVIF · up to 5 MB).'}
                </p>
                <div className="admin-project-image-actions">
                  <label className="admin-upload-button">
                    {busy ? 'Uploading…' : projectDraft.imageKey ? 'Replace project image' : 'Upload project image'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void uploadProjectImage(file); }} />
                  </label>
                  {projectDraft.imageKey && (
                    <button className="admin-link-button" type="button" onClick={() => updateProject('imageKey', null)}>
                      {projectDraft.demo?.trim() ? 'Use deployed screenshot instead' : 'Remove uploaded image'}
                    </button>
                  )}
                </div>
              </div>
              {(projectDraft.imageKey || projectDraft.demo?.trim()) && (
                <div className="admin-project-image-preview">
                  <img
                    src={projectDraft.imageKey ? assetUrl(projectDraft.imageKey) : `/api/project-preview?url=${encodeURIComponent(projectDraft.demo.trim())}`}
                    alt={`${projectDraft.name || 'Project'} cover preview`}
                  />
                </div>
              )}
            </div>
            <div className="admin-form-actions"><span>Changes publish to the public portfolio after saving.</span><button className="admin-button admin-button--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : mode === 'new' ? 'Add project' : 'Save project'}</button></div>
          </form>
        </section>}

        {section === 'skills' && <section className="admin-workspace" aria-labelledby="skill-editor-title">
          <aside className="admin-list"><div className="admin-list-heading"><div><span className="micro-label">PORTFOLIO</span><h2>Skills</h2></div><button type="button" className="admin-add" onClick={beginNewSkill} aria-label="Add a skill group">+</button></div>
            {content.skills.map((group) => <button key={group.id} className={`admin-list-item${mode === 'edit' && selectedSkill === group.id ? ' is-active' : ''}`} type="button" onClick={() => { setMode('edit'); setSelectedSkill(group.id); setNotice(''); }}><span className="admin-list-index">{String(content.skills.indexOf(group) + 1).padStart(2, '0')}</span><span><strong>{group.name || skillNames[group.id] || group.id}</strong><small>{group.items.length} skills</small></span></button>)}
          </aside>
          <form className="admin-editor" onSubmit={submitSkill}>
            <div className="admin-editor-heading"><div><span className="micro-label">{mode === 'new' ? 'NEW GROUP' : `SKILLS / ${skillDraft.id || '—'}`}</span><h2 id="skill-editor-title">{mode === 'new' ? 'Add a skill group' : 'Edit skills'}</h2></div><span className="admin-draft-badge">{mode === 'new' ? 'DRAFT' : 'SAVED'}</span></div>
            <div className="admin-field-grid">
              <label>Group name<input required maxLength="80" value={skillDraft.name} onChange={(event) => { updateSkill('name', event.target.value); if (mode === 'new' && !skillDraft.id) updateSkill('id', fieldId(event.target.value)); }} /></label>
              <label>Group ID<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="48" value={skillDraft.id} onChange={(event) => updateSkill('id', event.target.value)} /><small>Lowercase letters, numbers, and hyphens.</small></label>
            </div>
            <label className="admin-full-field">Short description<textarea rows="3" maxLength="240" value={skillDraft.description} onChange={(event) => updateSkill('description', event.target.value)} /></label>
            <label className="admin-full-field">Skills<textarea required rows="7" maxLength="2400" value={Array.isArray(skillDraft.items) ? skillDraft.items.join('\n') : skillDraft.itemsText || ''} onChange={(event) => updateSkill('items', splitList(event.target.value))} /><small>One skill per line or comma-separated; up to 40.</small></label>
            <div className="admin-form-actions"><span>Keep each item concise for the public skill list.</span><button className="admin-button admin-button--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : mode === 'new' ? 'Add skill group' : 'Save skills'}</button></div>
          </form>
        </section>}

        {section === 'knowledge' && <section className="admin-assets" aria-labelledby="knowledge-title">
          <div className="admin-assets-intro">
            <div>
              <span className="micro-label">ASK MIILI AI · KNOWLEDGE BASE</span>
              <h2 id="knowledge-title">Train your AI chatbot</h2>
              <p>Upload PDFs, Word docs, spreadsheets (XLSX/CSV), Markdown/text, or images. Files are stored in {knowledgeStatus.storage === 'supabase' ? `Supabase Storage (${knowledgeStatus.bucket})` : 'local storage (add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env for Supabase)'}.</p>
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
                  <button className="admin-link-button" type="button" disabled={busy} onClick={() => removeKnowledgeSource(source.id, source.title)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        </section>}

        {section === 'assets' && <section className="admin-assets" aria-labelledby="assets-title">
          <div className="admin-assets-intro"><div><span className="micro-label">PUBLIC PROFILE</span><h2 id="assets-title">Portrait & CV</h2><p>These files are public portfolio assets. Choose files you intend every visitor to be able to view.</p></div><span className="admin-public-mark">PUBLIC</span></div>
          <div className="admin-asset-grid">
            <article className="admin-asset-card"><span className="micro-label">01 / HERO PORTRAIT</span><div className="admin-portrait-preview"><img src={getEffectiveHeroPortraitUrl(content.portraitKey ? assetUrl(content.portraitKey) : null)} alt="Current public hero portrait" /></div><h3>Hero portrait</h3><p>Upload a replacement here; the supplied default stays active until you save it. JPEG, PNG, WebP, or AVIF · up to 5 MB.</p><label className="admin-upload-button">{busy ? 'Uploading…' : content.portraitKey ? 'Replace hero image' : 'Upload hero image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(event) => uploadAsset('portrait', event.target.files?.[0])} /></label>{content.portraitKey && <button className="admin-link-button" type="button" onClick={() => setContent((current) => ({ ...current, portraitKey: null }))}>Use supplied default portrait</button>}</article>
            <article className="admin-asset-card"><span className="micro-label">02 / CV</span><div className="admin-cv-preview"><span aria-hidden="true">PDF</span><strong>{content.cvKey ? 'CV is ready' : 'No CV uploaded'}</strong></div><h3>Downloadable CV</h3><p>PDF only · up to 10 MB. The file is publicly accessible when set.</p><label className="admin-upload-button">{busy ? 'Uploading…' : content.cvKey ? 'Replace CV' : 'Upload CV'}<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => uploadAsset('cv', event.target.files?.[0])} /></label>{content.cvKey && <button className="admin-link-button" type="button" onClick={() => setContent((current) => ({ ...current, cvKey: null }))}>Remove from portfolio</button>}</article>
          </div>
          <div className="admin-form-actions admin-assets-save"><span>Save makes the selected portrait or CV live on the public site.</span><button className="admin-button admin-button--primary" type="button" disabled={busy} onClick={saveAssets}>{busy ? 'Working…' : 'Save profile files'}</button></div>
          <p className="admin-storage-note">Replacing or removing a file updates the portfolio reference. Previously uploaded storage objects remain in project storage; this dashboard does not delete stored files.</p>
        </section>}
      </>}
    </div>
  </main>;
}
