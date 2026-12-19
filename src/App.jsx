import { useEffect, useMemo, useRef, useState } from 'react';
import { languageOptions, useLanguage } from './i18n/LanguageContext.jsx';
import { projects as defaultProjects, skills as defaultSkills, socialLinks } from './data/content.js';
import { filterProjects } from './data/filterProjects.js';
import { defaultHeroPortraitUrl, getEffectiveHeroPortraitUrl } from './data/heroPortrait.js';
import AdminDashboard from './AdminDashboard.jsx';
import RotatingHeroHeadline from './RotatingHeroHeadline.jsx';

const sectionIds = ['home', 'about', 'skills', 'journey', 'experience', 'projects', 'lab', 'contact'];
const navKeys = ['home', 'about', 'skills', 'journey', 'experience', 'projects', 'lab', 'contact'];

function ArrowIcon({ diagonal = false }) {
  return <svg aria-hidden="true" viewBox="0 0 18 18" fill="none"><path d={diagonal ? 'M4.5 13.5 13 5M5.5 5H13v7.5' : 'M3.5 9h10m-4-4 4 4-4 4'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function CodeIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m7 5-5 5 5 5m6-10 5 5-5 5m-1-12-4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ChatIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M17 9.5a6.7 6.7 0 0 1-7 6.5 7.7 7.7 0 0 1-3.2-.7L3 16l1-3.1A6.2 6.2 0 0 1 3 9.5 6.7 6.7 0 0 1 10 3a6.7 6.7 0 0 1 7 6.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
}

function MapPinIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M16 8.2c0 4.2-6 9.3-6 9.3S4 12.4 4 8.2a6 6 0 1 1 12 0Z" fill="currentColor"/><circle cx="10" cy="8" r="2" fill="#09090B"/></svg>;
}

function ChevronIcon({ open = false }) {
  return <svg aria-hidden="true" className={open ? 'chevron is-open' : 'chevron'} viewBox="0 0 18 18" fill="none"><path d="m4.5 6.75 4.5 4.5 4.5-4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function SectionHeading({ eyebrow, title, intro, className = '' }) {
  return <div className={`section-heading ${className}`}>
    <span className="eyebrow"><span className="eyebrow-dot" />{eyebrow}</span>
    <h2>{title}</h2>
    {intro && <p className="section-intro">{intro}</p>}
  </div>;
}

function Reveal({ children, className = '', delay = 0 }) {
  const node = useRef(null);
  useEffect(() => {
    const element = node.current;
    if (!element) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      element.classList.add('is-visible');
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        element.classList.add('is-visible');
        observer.disconnect();
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={node} className={`reveal ${className}`} style={{ '--reveal-delay': `${delay}ms` }}>{children}</div>;
}

function LanguagePicker({ compact = false }) {
  const { language, setLanguage, t } = useLanguage();
  return <label className={`language-picker${compact ? ' language-picker--compact' : ''}`}>
    <span className="sr-only">{t.languageName}</span>
    <span className="language-globe" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.25"/><path d="M2.9 10h14.2M10 2.75c2.15 2.02 3.15 4.43 3.15 7.25s-1 5.23-3.15 7.25C7.85 15.23 6.85 12.82 6.85 10s1-5.23 3.15-7.25Z" stroke="currentColor" strokeWidth="1.1"/></svg></span>
    <span className="language-code" aria-hidden="true">{language.toUpperCase()}</span>
    <select aria-label={t.languageName} value={language} onChange={(event) => setLanguage(event.target.value)}>
      {languageOptions.map((item) => <option value={item.code} key={item.code}>{item.native}</option>)}
    </select>
    <ChevronIcon />
  </label>;
}

function BrandLogo({ footer = false }) {
  return <img className={`brand-logo${footer ? ' brand-logo--footer' : ''}`} src="/brand-logo.png" alt="MW — million.wariso // full-stack · ai engineer" />;
}

function SiteHeader() {
  const { t } = useLanguage();
  const [active, setActive] = useState('home');
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const targets = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    if (!('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: '-22% 0px -62% 0px', threshold: [0, 0.15, 0.4, 0.75] });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    document.body.classList.toggle('menu-open', menuOpen);
    return () => document.body.classList.remove('menu-open');
  }, [menuOpen]);

  return <header className="site-header">
    <a className="brand" href="#home" aria-label="Million Wariso home" onClick={() => setMenuOpen(false)}>
      <BrandLogo />
    </a>
    <button className={`menu-toggle${menuOpen ? ' is-open' : ''}`} type="button" aria-label={menuOpen ? t.nav.closeMenu : t.nav.menu} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
      <span /><span />
    </button>
    <nav className={`primary-nav${menuOpen ? ' is-open' : ''}`} aria-label={[t.nav.home, t.nav.about, t.nav.skills, t.nav.journey, t.nav.experience, t.nav.projects, t.nav.lab, t.nav.contact].join(' · ')}>
      {navKeys.map((key, index) => <a key={key} href={`#${sectionIds[index]}`} className={active === sectionIds[index] ? 'is-active' : ''} aria-current={active === sectionIds[index] ? 'location' : undefined} onClick={() => setMenuOpen(false)}>{t.nav[key]}</a>)}
      <div className="mobile-nav-actions"><LanguagePicker compact /><a className="nav-talk" href="#contact" onClick={() => setMenuOpen(false)}>{t.nav.talk}<ArrowIcon diagonal /></a></div>
    </nav>
    <div className="header-actions"><LanguagePicker compact /><a className="nav-talk" href="#contact">{t.nav.talk}<ArrowIcon diagonal /></a></div>
  </header>;
}

function SocialLinks({ compact = false }) {
  const { t } = useLanguage();
  return <div className={`social-links${compact ? ' social-links--compact' : ''}`}>
    {socialLinks.map((social) => <a key={social.label} href={social.href} target="_blank" rel="noreferrer" aria-label={`${social.label} — ${t.common.newTab}`}>
      {social.label === 'GitHub' ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.76-.24.76-.54v-2.1c-3.1.67-3.75-1.32-3.75-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.02-.7.08-.69.08-.69 1.13.08 1.73 1.17 1.73 1.17 1 .72 2.62.51 3.26.39.1-.73.39-1.23.71-1.51-2.48-.28-5.09-1.24-5.09-5.51 0-1.22.44-2.22 1.17-3-.12-.29-.51-1.43.11-2.97 0 0 .95-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.1-1.45 3.05-1.15 3.05-1.15.62 1.54.23 2.68.11 2.97.73.78 1.17 1.78 1.17 3 0 4.28-2.62 5.22-5.11 5.5.4.35.76 1.03.76 2.08v3.08c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z"/></svg>
        : social.label === 'LinkedIn' ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 2H3.55C2.69 2 2 2.68 2 3.52v16.96c0 .84.69 1.52 1.55 1.52h16.9c.86 0 1.55-.68 1.55-1.52V3.52c0-.84-.69-1.52-1.55-1.52ZM8 18H5V9h3v9ZM6.5 7.77a1.74 1.74 0 1 1 0-3.48 1.74 1.74 0 0 1 0 3.48ZM19 18h-3v-4.38c0-1.05-.02-2.4-1.46-2.4-1.46 0-1.68 1.14-1.68 2.32V18h-3V9h2.88v1.23h.04c.4-.71 1.38-1.46 2.84-1.46C18.66 8.77 19 10.7 19 13.2V18Z"/></svg>
        : <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M21.8 4.5 18.6 19c-.24 1.02-.83 1.27-1.68.79l-4.66-3.43-2.25 2.17c-.25.25-.46.46-.94.46l.33-4.75 8.65-7.82c.38-.33-.08-.52-.59-.19L6.77 13.1 2.2 11.67c-.99-.31-1.01-.99.2-1.47l17.9-6.9c.83-.3 1.56.2 1.5 1.2Z"/></svg>}
    </a>)}
  </div>;
}

function ProfileArt({ portraitUrl }) {
  const { t } = useLanguage();
  const [failedPortraits, setFailedPortraits] = useState([]);
  useEffect(() => setFailedPortraits([]), [portraitUrl]);
  const displayedPortraitUrl = [portraitUrl, defaultHeroPortraitUrl].find((url) => url && !failedPortraits.includes(url)) || null;
  return <div className={`hero-art${displayedPortraitUrl ? ' has-portrait' : ''}`} role="img" aria-label={t.hero.portrait}>
    <span className="art-watermark" aria-hidden="true">MW</span>
    <span className="art-dot-grid" aria-hidden="true" />
    <div className="orbit orbit--one" /><div className="orbit orbit--two" />
    <span className="orbit-dot orbit-dot--one" /><span className="orbit-dot orbit-dot--two" />
    <div className="portrait-card">
      <div className="portrait-topline"><span>MW / 01</span><span>ETH · 2026</span></div>
      <div className="portrait-image">
        {displayedPortraitUrl ? <img src={displayedPortraitUrl} alt={t.hero.portrait} onError={() => setFailedPortraits((current) => current.includes(displayedPortraitUrl) ? current : [...current, displayedPortraitUrl])} /> : <>
          <div className="portrait-glow" />
          <span className="portrait-letters">M<span>W</span></span>
          <span className="portrait-coordinate">{t.hero.craft}</span>
          <svg className="portrait-lines" viewBox="0 0 420 480" fill="none" aria-hidden="true"><path d="M40 385C113 323 106 174 210 117s113-11 170-64M66 428c79-78 68-153 149-194 54-27 97 8 150-67" stroke="currentColor" strokeOpacity=".3" /><circle cx="287" cy="162" r="112" stroke="currentColor" strokeOpacity=".18" /><circle cx="287" cy="162" r="76" stroke="currentColor" strokeOpacity=".18" /></svg>
        </>}
      </div>
      <div className="portrait-bottomline"><span>{t.hero.portrait}</span><span aria-hidden="true">MW</span></div>
    </div>
    <div className="art-chip art-chip--top"><span className="chip-pulse" />{t.hero.craft}</div>
    <div className="art-chip art-chip--bottom"><span className="chip-index">01</span>{t.hero.orbital}</div>
    <div className="art-cross art-cross--one">+</div><div className="art-cross art-cross--two">+</div>
    <span className="art-code art-code--one">{`{ ... }`}</span>
  </div>;
}

function trackAnalytics(type, projectId = '') {
  try {
    const payload = JSON.stringify({ type, projectId });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/analytics', new Blob([payload], { type: 'application/json' }));
    } else {
      void fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Analytics must never interrupt user actions.
  }
}

function Hero({ portraitUrl, cvUrl }) {
  const { t } = useLanguage();
  return <section className="hero section-wrap" id="home">
    <div className="hero-layout">
      <div className="hero-copy">
        <Reveal><span className="eyebrow hero-eyebrow"><span className="eyebrow-dot" />{t.hero.eyebrow}</span></Reveal>
        <Reveal delay={90}><RotatingHeroHeadline pickerLabel={t.hero.headlinePickerLabel} optionLabel={t.hero.headlineOptionLabel} /></Reveal>
        <Reveal delay={150}><div className="hero-intro"><p className="hero-role sr-only">{t.hero.role}</p><p className="hero-description">{t.hero.description}</p></div></Reveal>
        <Reveal delay={185}><span className="location-marker hero-location"><MapPinIcon />{t.common.location}</span></Reveal>
        <Reveal delay={220}><div className="hero-ctas">
          <a className="button button--primary" href="#projects"><CodeIcon />{t.hero.work}<ArrowIcon /></a>
          <a className="button button--quiet" href="#contact"><ChatIcon />{t.hero.connect}</a>
          {cvUrl ? <a className="button button--cv" href="/api/cv" download="Million-Wariso-CV.pdf" onClick={() => trackAnalytics('cv')}>{t.hero.cv}<span className="download-icon">↓</span></a> : <button className="button button--cv" type="button" disabled title={t.hero.cvNote} aria-describedby="cv-note">{t.hero.cv}<span className="download-icon">↓</span></button>}
        </div>{!cvUrl && <p className="cv-note" id="cv-note">{t.hero.cvNote}</p>}</Reveal>
        <Reveal delay={280}><div className="hero-socials"><SocialLinks compact /></div></Reveal>
      </div>
      <Reveal className="hero-art-reveal" delay={170}><ProfileArt portraitUrl={portraitUrl} /></Reveal>
    </div>
    <svg className="hero-network" viewBox="0 0 520 100" fill="none" aria-hidden="true"><path d="M0 80 42 41l46 38 44-50 56 39 44-43 42 51 51-40 48 35 55-43 44 25 48-32" stroke="currentColor" strokeOpacity=".32"/><path d="m42 41 15 58m75-70 4 74m56-35 12 53m86-43 3 52m48-92 9 79m94-100 9 87" stroke="currentColor" strokeOpacity=".18"/>{[[42,41],[88,79],[132,29],[188,68],[232,25],[274,76],[325,36],[373,71],[428,28],[472,53]].map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r="2.2" fill="currentColor" fillOpacity=".65"/>)}</svg>
    <a className="scroll-cue" href="#about"><span className="scroll-line" /><span className="scroll-down-icon" aria-hidden="true">↓</span>{t.common.scroll}</a>
    <span className="hero-index">01 — 08</span>
  </section>;
}

function About() {
  const { t } = useLanguage();
  const factCards = [
    { id: 'education', index: '01', label: t.about.education, value: t.about.educationValue, meta: t.about.university },
    { id: 'study', index: '02', label: t.about.study, value: t.about.year, meta: t.about.identity },
    { id: 'interests', index: '03', label: t.about.interests, value: t.about.interestList, meta: t.about.locationValue },
  ];
  return <section className="section-wrap section-about" id="about">
    <div className="section-grid about-grid">
      <Reveal><SectionHeading eyebrow={t.about.eyebrow} title={t.about.title} /></Reveal>
      <Reveal className="about-copy" delay={80}><p className="about-lead">{t.about.p1}</p><p>{t.about.p2}</p><p>{t.about.p3}</p></Reveal>
    </div>
    <div className="about-lower">
      <Reveal className="philosophy-card"><span className="philosophy-mark">“</span><p>{t.about.philosophy}</p><span className="card-caption">{t.about.profile}</span><div className="philosophy-spark" /></Reveal>
      <div className="facts-grid">{factCards.map((item, index) => <Reveal key={item.id} delay={index * 70}><article className="fact-card"><span className="fact-index">{item.index} / 03</span><span className="fact-label">{item.label}</span><strong>{item.value}</strong><small>{item.meta}</small></article></Reveal>)}</div>
    </div>
  </section>;
}

function Skills({ skillsData }) {
  const { language, t } = useLanguage();
  return <section className="section-wrap section-skills" id="skills">
    <div className="section-grid skills-heading"><Reveal><SectionHeading eyebrow={t.skills.eyebrow} title={t.skills.title} /></Reveal><Reveal delay={70}><p className="section-intro">{t.skills.intro}</p></Reveal></div>
    <div className="skill-list">{skillsData.map((group, index) => <Reveal key={group.id} delay={index * 55}><article className="skill-row"><div className="skill-heading"><span className="skill-index">{String(index + 1).padStart(2, '0')}</span><div><h3>{(language === 'en' && group.name) || t.skills.groups[group.id] || group.name || group.id}</h3><p>{(language === 'en' && group.description) || t.skills.descriptors[group.id] || group.description || ''}</p></div></div><div className="skill-tags">{group.items.map((item) => <span key={item} className="skill-tag">{item}</span>)}</div><span className="skill-arrow" aria-hidden="true"><ArrowIcon diagonal /></span></article></Reveal>)}</div>
    <p className="skill-footnote"><span className="tiny-pulse" />{t.skills.note}</p>
  </section>;
}

function Journey() {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(() => new Set([0]));
  const toggle = (index) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });
  return <section className="section-wrap section-journey" id="journey">
    <div className="journey-head"><Reveal><SectionHeading eyebrow={t.journey.eyebrow} title={t.journey.title} intro={t.journey.intro} /></Reveal><Reveal delay={100}><div className="course-card"><span className="course-icon">✳</span><span className="course-date">{t.journey.period}</span><strong>{t.journey.completed}</strong><small>{t.journey.scholarship}</small></div></Reveal></div>
    <Reveal><div className="journey-progress"><div className="journey-progress-top"><span>{t.journey.phasesLabel}</span><span>04 / 04 <i>·</i> {t.journey.completed}</span></div><div className="progress-track"><span className="progress-fill" /></div><div className="progress-nodes">{t.journey.phases.map((phase, index) => <span className="progress-node" key={phase.title}><i>{String(index + 1).padStart(2, '0')}</i><small>{phase.title}</small></span>)}</div></div></Reveal>
    <div className="phase-list">{t.journey.phases.map((phase, index) => {
      const open = expanded.has(index);
      const panelId = `phase-panel-${index}`;
      return <Reveal key={phase.title} delay={index * 45}><article className={`phase-card${open ? ' is-open' : ''}`}>
        <button className="phase-trigger" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => toggle(index)}>
          <span className="phase-number">0{index + 1}</span><span className="phase-name"><strong>{phase.title}</strong><small>{phase.summary}</small></span><span className="phase-status">{t.journey.phaseStatus}</span><ChevronIcon open={open} />
        </button>
        {open && <div className="phase-content" id={panelId}><p className="phase-content-label">{t.journey.studied}</p><div className="topic-cloud">{phase.topics.map((topic) => <span key={topic}>{topic}</span>)}</div></div>}
      </article></Reveal>;
    })}</div>
    <Reveal><p className="journey-ongoing"><span className="ongoing-mark">↗</span>{t.journey.ongoing}</p></Reveal>
  </section>;
}

function Experience() {
  const { t } = useLanguage();
  return <section className="section-wrap section-experience" id="experience">
    <div className="section-grid experience-heading"><Reveal><SectionHeading eyebrow={t.experience.eyebrow} title={t.experience.title} /></Reveal><Reveal delay={80}><p className="section-intro">{t.experience.intro}</p></Reveal></div>
    <div className="experience-list">{t.experience.items.map((item, index) => <Reveal key={`${item.org}-${item.role}`} delay={index * 45}><article className={`experience-entry${item.status === 'verify' ? ' experience-entry--verify' : ''}`}>
      <div className="experience-index"><span>{String(index + 1).padStart(2, '0')}</span><i /></div>
      <div className="experience-role"><h3>{item.role}</h3><p>{item.org}</p></div>
      <span className={`experience-status experience-status--${item.status}`}>{item.status === 'verify' ? t.experience.verify : item.status === 'former' ? t.experience.former : t.experience.provided}</span>
    </article></Reveal>)}</div>
  </section>;
}

function getProjectPreviewSrc(project) {
  if (!project) return '';
  if (project.imageUrl) return project.imageUrl;
  if (project.imageKey) return `/manus-storage/${project.imageKey}`;
  if (project.demo) return `/api/project-preview?url=${encodeURIComponent(project.demo)}`;
  return '';
}

function ProjectCoverVisual({ project, indexLabel, categoryLabel, isDialog = false }) {
  const previewSrc = getProjectPreviewSrc(project);
  const [loadedSrc, setLoadedSrc] = useState('');
  const [failedSrc, setFailedSrc] = useState('');

  useEffect(() => {
    setLoadedSrc('');
    setFailedSrc('');
  }, [previewSrc]);

  const showImage = Boolean(previewSrc) && failedSrc !== previewSrc;
  const isLoaded = showImage && loadedSrc === previewSrc;

  return <>
    {showImage && <img
      className={`project-cover-image${isLoaded ? ' is-loaded' : ''}`}
      src={previewSrc}
      alt={`${project.name} preview`}
      loading={isDialog ? 'eager' : 'lazy'}
      onLoad={() => setLoadedSrc(previewSrc)}
      onError={() => setFailedSrc(previewSrc)}
    />}
    <span className="cover-index">{indexLabel}</span>
    <span className="cover-kind">{categoryLabel}</span>
    <span className="cover-mark">{project.mark}</span>
    <span className="cover-orbit" />
    {!isDialog && <span className="cover-corner"><ArrowIcon diagonal /></span>}
  </>;
}

function ProjectDialog({ project, onClose, total = 7 }) {
  const { language, t } = useLanguage();
  const dialogRef = useRef(null);
  useEffect(() => {
    if (project && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [project]);
  const handleClose = () => { if (dialogRef.current?.open) dialogRef.current.close(); onClose(); };
  const closeOnBackdrop = (event) => { if (event.target === dialogRef.current) handleClose(); };
  if (!project) return null;
  const title = language === 'en' ? project.description || t.projects.descriptions[project.id] || '' : t.projects.descriptions[project.id] || project.description || '';
  const hasPreview = Boolean(getProjectPreviewSrc(project));
  return <dialog ref={dialogRef} className="project-dialog" onClose={onClose} onClick={closeOnBackdrop}>
    <div className="dialog-top"><span className="eyebrow"><span className="eyebrow-dot" />{t.projects.details}</span><button type="button" className="icon-button" aria-label={t.projects.close} onClick={handleClose}>×</button></div>
    <div className={`project-cover project-cover--${project.tone} project-cover--dialog${hasPreview ? ' has-preview' : ''}`}>
      <ProjectCoverVisual project={project} indexLabel={`${project.number} / ${String(total).padStart(2, '0')}`} categoryLabel={t.projects.filters[project.category]} isDialog />
    </div>
    <h2>{project.name}</h2><p className="dialog-description">{title}</p>
    <h3 className="dialog-label">{t.projects.technologies}</h3><div className="skill-tags dialog-tags">{project.tags.map((tag) => <span className="skill-tag" key={tag}>{tag}</span>)}</div>
    {project.demo ? <a className="button button--primary dialog-action" href={project.demo} target="_blank" rel="noreferrer" onClick={() => trackAnalytics('demo', project.id)}>{t.projects.open}<ArrowIcon diagonal /></a> : <p className="dialog-no-demo">{t.projects.noDemo}</p>}
  </dialog>;
}

function Projects({ projectsData }) {
  const { language, t } = useLanguage();
  const [filter, setFilter] = useState('all');
  const [selectedProject, setSelectedProject] = useState(null);
  const filters = ['all', 'web', 'ai', 'business', 'dev'];
  const visibleProjects = useMemo(() => filterProjects(projectsData, filter), [projectsData, filter]);
  const openProject = (project) => {
    setSelectedProject(project);
    trackAnalytics('project', project.id);
  };
  return <section className="section-wrap section-projects" id="projects">
    <div className="projects-heading"><Reveal><SectionHeading eyebrow={t.projects.eyebrow} title={t.projects.title} intro={t.projects.intro} /></Reveal><Reveal delay={80}><span className="project-total"><strong>{String(projectsData.length).padStart(2, '0')}</strong><small>{t.projects.eyebrow}</small></span></Reveal></div>
    <div className="project-filters" role="group" aria-label={t.projects.title}>{filters.map((key) => <button key={key} type="button" className={filter === key ? 'is-active' : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>{t.projects.filters[key]}</button>)}</div>
    <div className="project-grid">{visibleProjects.map((project, index) => <Reveal key={project.id} delay={(index % 3) * 70}><article className="project-card">
      <button className={`project-cover project-cover--${project.tone}${getProjectPreviewSrc(project) ? ' has-preview' : ''}`} type="button" onClick={() => openProject(project)} aria-label={`${t.common.viewDetails}: ${project.name}`}>
        <ProjectCoverVisual project={project} indexLabel={`${project.number || String(index + 1).padStart(2, '0')} / ${String(projectsData.length).padStart(2, '0')}`} categoryLabel={t.projects.filters[project.category]} />
      </button>
      <div className="project-card-content"><div className="project-title-line"><h3>{project.name}</h3><span className={`project-status project-status--${project.status}`}>{project.status === 'live' ? t.projects.live : project.status === 'development' ? t.projects.development : t.projects.concept}</span></div>
        <p>{language === 'en' ? project.description || t.projects.descriptions[project.id] || '' : t.projects.descriptions[project.id] || project.description || ''}</p><div className="project-tags">{project.tags.slice(0, 4).map((tag) => <span key={tag}>{tag}</span>)}</div>
        <div className="project-card-footer"><button className="text-action" type="button" onClick={() => openProject(project)}>{t.common.viewDetails}<ArrowIcon diagonal /></button>{project.demo ? <a className="project-demo" href={project.demo} target="_blank" rel="noreferrer" aria-label={`${project.name} — ${t.projects.open}`} onClick={() => trackAnalytics('demo', project.id)}>{t.projects.open}<ArrowIcon diagonal /></a> : <span className="project-demo project-demo--quiet">{t.projects.noDemo}</span>}</div>
      </div>
    </article></Reveal>)}</div>
    <ProjectDialog project={selectedProject} total={projectsData.length} onClose={() => setSelectedProject(null)} />
  </section>;
}

function AILab({ onOpenChat }) {
  const { t } = useLanguage();
  return <section className="section-wrap section-lab" id="lab">
    <div className="lab-top"><Reveal><div className="lab-brand"><span className="lab-sigil">M<span>·</span></span><span>AI / 01<br /><small>MILICHAT</small></span></div></Reveal><Reveal delay={60}><SectionHeading eyebrow={t.lab.eyebrow} title={t.lab.title} intro={t.lab.description} /></Reveal></div>
    <div className="lab-showcase">
      <Reveal className="lab-feature-card"><div className="lab-feature-orbit" /><span className="lab-tag">{t.lab.tagline}</span><div className="lab-emblem">M<span>i</span></div><p>{t.lab.availability}</p><button className="button button--primary" type="button" onClick={onOpenChat}>{t.lab.openChat}<ArrowIcon /></button></Reveal>
      <Reveal className="architecture-card" delay={100}><span className="eyebrow"><span className="eyebrow-dot" />{t.lab.architectureTitle}</span><p>{t.lab.architectureIntro}</p><div className="architecture-flow" aria-label={t.lab.architectureTitle}>{t.lab.steps.map((step, index) => <div className="architecture-step" key={step}><span className="architecture-step-number">0{index + 1}</span><strong>{step}</strong>{index < t.lab.steps.length - 1 && <span className="flow-arrow"><ArrowIcon /></span>}</div>)}</div><div className="lab-bottom"><div><span className="micro-label">{t.lab.techLabel}</span><div className="tech-cloud">{t.lab.tech.map((tech) => <span key={tech}>{tech}</span>)}</div></div><a className="text-action" href="#lab-architecture">{t.lab.architecture}<ArrowIcon diagonal /></a></div></Reveal>
    </div>
    <div className="lab-detail-grid" id="lab-architecture"><Reveal><div className="lab-detail-block"><span className="micro-label">{t.lab.featuresTitle}</span>{t.lab.features.map((feature, index) => <p className="lab-detail-row" key={feature}><span>0{index + 1}</span>{feature}</p>)}</div></Reveal><Reveal delay={90}><div className="lab-detail-block"><span className="micro-label">{t.lab.examplesTitle}</span><div className="example-list">{t.lab.examples.map((example) => <button key={example} type="button" onClick={() => onOpenChat(example)}>{example}<ArrowIcon /></button>)}</div></div></Reveal></div>
  </section>;
}

function Contact() {
  const { t } = useLanguage();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error === 'contact_rate_limited' ? 'Too many messages sent. Please try again in a few minutes.' : t.contact.sendError);
      }
      if (!result.emailDelivered && result.recipient) {
        void fetch(`https://formsubmit.co/ajax/${encodeURIComponent(result.recipient)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: form.name.trim(),
            email: form.email.trim(),
            _replyto: form.email.trim(),
            _subject: `[Portfolio] ${form.subject.trim()}`,
            message: form.message.trim(),
            _template: 'table',
          }),
        }).catch(() => {});
      }
      setForm({ name: '', email: '', subject: '', message: '', website: '' });
      setStatus({ type: 'success', text: t.contact.sent });
    } catch (error) {
      setStatus({ type: 'error', text: error.message || t.contact.sendError });
    } finally {
      setBusy(false);
    }
  };

  return <section className="section-wrap section-contact" id="contact">
    <div className="contact-layout"><Reveal><SectionHeading eyebrow={t.contact.eyebrow} title={t.contact.title} intro={t.contact.intro} /><div className="contact-direct"><span className="micro-label">{t.contact.connectDirect}</span><SocialLinks /><a className="contact-email" href="mailto:millionwariso83@gmail.com">millionwariso83@gmail.com<ArrowIcon diagonal /></a><a className="contact-telegram" href="https://t.me/miiliwar" target="_blank" rel="noreferrer">{t.contact.telegram}<ArrowIcon diagonal /></a></div></Reveal>
      <Reveal className="contact-form-wrap" delay={100}><form className="contact-form" onSubmit={handleSubmit}>
        <div className="sr-only" aria-hidden="true"><label>Website<input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm((c) => ({ ...c, website: event.target.value }))} /></label></div>
        <div className="form-row"><label>{t.contact.name}<input type="text" name="name" autoComplete="name" required maxLength="120" value={form.name} onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))} /></label><label>{t.contact.email}<input type="email" name="email" autoComplete="email" required maxLength="254" value={form.email} onChange={(event) => setForm((c) => ({ ...c, email: event.target.value }))} /></label></div>
        <label>{t.contact.subject}<input type="text" name="subject" required maxLength="180" value={form.subject} onChange={(event) => setForm((c) => ({ ...c, subject: event.target.value }))} /></label><label>{t.contact.message}<textarea name="message" rows="4" required maxLength="5000" value={form.message} onChange={(event) => setForm((c) => ({ ...c, message: event.target.value }))} /></label>
        <button className="button button--primary form-submit" type="submit" disabled={busy}>{busy ? t.contact.sending : t.contact.send}<ArrowIcon /></button>
        {status ? <p className={`form-status form-status--${status.type}`} role="status"><span className="notice-dot" />{status.text}</p> : <p className="form-unavailable"><span className="notice-dot notice-dot--ok" />{t.contact.formNote}</p>}
      </form></Reveal>
    </div>
  </section>;
}

function SiteFooter() {
  const { t } = useLanguage();
  return <footer className="site-footer section-wrap"><div className="footer-main"><a className="brand brand--footer" href="#home" aria-label="Million Wariso home"><BrandLogo footer /></a><p>{t.footer.line}</p><a className="back-top" href="#home">{t.footer.back}<ArrowIcon diagonal /></a></div><div className="footer-bottom"><span>© {new Date().getFullYear()} MILLION WARISO. {t.footer.copyright}</span><div className="footer-meta"><span>{t.footer.made}</span><LanguagePicker compact /></div></div></footer>;
}

const chatLanguages = [
  { code: 'auto', native: 'Auto' },
  { code: 'en', native: 'English' },
  { code: 'am', native: 'አማርኛ' },
  { code: 'om', native: 'Afaan Oromoo' },
  { code: 'ar', native: 'العربية' },
];

function getSavedChatLanguage() {
  if (typeof window === 'undefined') return 'auto';
  const value = window.localStorage.getItem('milichat-language');
  return chatLanguages.some((item) => item.code === value) ? value : 'auto';
}

function WidgetBubbleIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>;
}

function safeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

const configuredChatApiUrl = safeHttpUrl(import.meta.env.VITE_MILICHAT_API_URL) || '/api/chat';
const configuredEmbedUrl = safeHttpUrl(import.meta.env.VITE_MILICHAT_EMBED_URL);

function ChatPanel({ title = 'Ask Miili AI', embed = false, onClose, initialQuestion = '', autoFocusInput = false }) {
  const { language, t } = useLanguage();
  const [chatLanguage, setChatLanguage] = useState(getSavedChatLanguage);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([]);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const panelDirection = chatLanguage === 'ar' || (chatLanguage === 'auto' && language === 'ar') ? 'rtl' : 'ltr';

  useEffect(() => { window.localStorage.setItem('milichat-language', chatLanguage); }, [chatLanguage]);
  useEffect(() => {
    if (initialQuestion) setInput(initialQuestion);
  }, [initialQuestion]);
  useEffect(() => {
    if (autoFocusInput) inputRef.current?.focus();
  }, [autoFocusInput]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy]);

  const addQuestion = async (rawQuestion) => {
    const question = rawQuestion.trim();
    if (!question || busy) return;
    const userMessage = { role: 'user', content: question };
    setMessages((current) => [...current, userMessage]);
    setInput('');
    setBusy(true);
    try {
      const response = await fetch(configuredChatApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, language: chatLanguage, history: messages.slice(-8).map(({ role, content }) => ({ role, content })) }),
      });
      if (!response.ok) throw new Error(`Chat request failed: ${response.status}`);
      const payload = await response.json();
      if (typeof payload.answer !== 'string' || !payload.answer.trim()) throw new Error('Chat response did not contain an answer');
      setMessages((current) => [...current, { role: 'assistant', content: payload.answer }]);
    } catch {
      setMessages((current) => [...current, { role: 'assistant', content: t.chat.error }]);
    } finally {
      setBusy(false);
    }
  };

  if (!embed && configuredEmbedUrl) {
    return <div className="chat-panel" role="dialog" aria-modal="false" aria-label={title} dir={panelDirection}>
      <div className="chat-header">
        <span className="chat-avatar">M<span>·</span></span>
        <div className="chat-head-copy"><strong>{title}</strong><small><i />{t.chat.subtitle}</small></div>
        <button className="icon-button chat-close" type="button" onClick={onClose} aria-label={t.chat.close}>×</button>
      </div>
      <iframe className="chat-embed-frame" src={configuredEmbedUrl} title={title} allow="microphone" />
    </div>;
  }

  return <div className={`chat-panel${embed ? ' chat-panel--embed' : ''}`} role={embed ? 'region' : 'dialog'} aria-modal="false" aria-label={title} dir={panelDirection}>
    <div className="chat-header">
      <span className="chat-avatar">M<span>·</span></span>
      <div className="chat-head-copy"><strong>{title}</strong><small><i />{t.chat.subtitle}</small></div>
      {!embed && <button className="icon-button chat-close" type="button" onClick={onClose} aria-label={t.chat.close}>×</button>}
    </div>
    <div className="chat-language"><label htmlFor="chat-language-select">{t.chat.language}</label><select id="chat-language-select" value={chatLanguage} onChange={(event) => setChatLanguage(event.target.value)}>{chatLanguages.map((item) => <option value={item.code} key={item.code}>{item.code === 'auto' ? t.chat.auto : item.native}</option>)}</select></div>
    <div className="chat-messages" ref={scrollRef} aria-live="polite">
      <div className="chat-message chat-message--assistant"><span className="message-avatar">M</span><div className="message-bubble"><p>{t.chat.greeting}</p></div></div>
      {messages.map((message, index) => <div className={`chat-message chat-message--${message.role}`} key={`${index}-${message.role}`}>
        {message.role === 'assistant' && <span className="message-avatar">M</span>}<div className="message-bubble"><p>{message.content}</p></div>
      </div>)}
      {busy && <div className="chat-message chat-message--assistant"><span className="message-avatar">M</span><div className="message-bubble chat-loading"><i /><i /><i /><span className="sr-only">{t.contact.sending}</span></div></div>}
    </div>
    <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); addQuestion(input); }}>
      <input ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} placeholder={t.chat.placeholder} aria-label={t.chat.placeholder} maxLength={1000} />
      <button type="submit" disabled={!input.trim() || busy} aria-label={t.chat.send}><ArrowIcon /></button>
    </form>
  </div>;
}

function FloatingChat({ openRequest = 0, initialQuestion = '' }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const fabRef = useRef(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      fabRef.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return <>
    {open && <ChatPanel title="Ask Miili AI" onClose={() => setOpen(false)} initialQuestion={initialQuestion} autoFocusInput />}
    <button ref={fabRef} className={`chat-fab chat-fab--pill${open ? ' is-open' : ''}`} type="button" aria-label={open ? t.chat.close : 'Ask Miili AI'} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <WidgetBubbleIcon />
      <span>{open ? t.common.close : 'Ask Miili AI'}</span>
    </button>
  </>;
}

function setMetaTag(selector, attrName, attrValue, content) {
  let tag = document.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setCanonicalUrl(href) {
  let link = document.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function EmbedChat() {
  const params = new URLSearchParams(window.location.search);
  const title = params.get('title')?.trim().slice(0, 60) || 'Ask Miili AI';
  useEffect(() => {
    document.title = `${title} — Million Wariso`;
    setMetaTag('meta[name="robots"]', 'name', 'robots', 'noindex, follow');
  }, [title]);
  return <main className="embed-shell"><ChatPanel title={title} embed autoFocusInput /></main>;
}

function PortfolioApp() {
  const { language, t } = useLanguage();
  const [content, setContent] = useState({
    projects: defaultProjects.map((project) => ({ ...project, description: '' })),
    skills: defaultSkills.map((group) => ({ ...group, name: '', description: '' })),
    portraitUrl: null,
    cvUrl: null,
  });
  const openChat = (question = '') => window.dispatchEvent(new CustomEvent('milichat-open', { detail: { question } }));
  useEffect(() => {
    let current = true;
    trackAnalytics('view');
    fetch('/api/content', { credentials: 'same-origin' })
      .then((response) => { if (!response.ok) throw new Error('content_unavailable'); return response.json(); })
      .then((value) => {
        if (current && Array.isArray(value.projects) && Array.isArray(value.skills)) setContent(value);
      })
      .catch(() => {});
    return () => { current = false; };
  }, []);
  useEffect(() => {
    const pageTitle = `Million Wariso — ${language === 'en' ? 'Full-Stack Developer & AI Engineer' : t.hero.role}`;
    const pageDescription = `${t.hero.role}. ${t.hero.description}`;
    const origin = window.location.origin;
    const canonicalUrl = `${origin}/`;
    document.title = pageTitle;
    setCanonicalUrl(canonicalUrl);
    setMetaTag('meta[name="description"]', 'name', 'description', pageDescription);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', pageTitle);
    setMetaTag('meta[property="og:description"]', 'property', 'og:description', pageDescription);
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    setMetaTag('meta[property="og:image"]', 'property', 'og:image', `${origin}/social-card.png`);
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
    setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', pageDescription);
    setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', `${origin}/social-card.png`);

    const jsonLdNode = document.getElementById('portfolio-jsonld');
    if (jsonLdNode) {
      const schema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Person',
            '@id': `${canonicalUrl}#million-wariso`,
            name: 'Million Wariso',
            alternateName: ['MW', 'Miiliwar'],
            url: canonicalUrl,
            jobTitle: t.hero.role,
            description: `${t.about.p1} ${t.about.p2}`.trim(),
            image: `${origin}${getEffectiveHeroPortraitUrl(content.portraitUrl)}`,
            nationality: { '@type': 'Country', name: 'Ethiopia' },
            alumniOf: [
              { '@type': 'CollegeOrUniversity', name: 'Haramaya University' },
              { '@type': 'EducationalOrganization', name: 'Evangadi Tech' },
            ],
            knowsAbout: content.skills.flatMap((group) => group.items || []).slice(0, 30),
            sameAs: socialLinks.map((item) => item.href),
          },
          {
            '@type': 'ProfilePage',
            name: pageTitle,
            url: canonicalUrl,
            mainEntity: { '@id': `${canonicalUrl}#million-wariso` },
            inLanguage: language,
          },
          {
            '@type': 'ItemList',
            name: 'Selected Projects by Million Wariso',
            itemListElement: content.projects.map((project, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              item: {
                '@type': 'CreativeWork',
                name: project.name,
                description: (language === 'en' ? project.description : t.projects.descriptions[project.id]) || t.projects.descriptions[project.id] || project.description || '',
                ...(project.demo ? { url: project.demo } : {}),
                keywords: Array.isArray(project.tags) ? project.tags.join(', ') : '',
              },
            })),
          },
        ],
      };
      jsonLdNode.textContent = JSON.stringify(schema);
    }
  }, [language, t, content]);

  const heroPortraitUrl = getEffectiveHeroPortraitUrl(content.portraitUrl);

  return <>
    <div className="site-noise" aria-hidden="true" /><div className="ambient-glow ambient-glow--one" aria-hidden="true" /><div className="ambient-glow ambient-glow--two" aria-hidden="true" />
    <SiteHeader />
    <main><Hero portraitUrl={heroPortraitUrl} cvUrl={content.cvUrl} /><About /><Skills skillsData={content.skills} /><Journey /><Experience /><Projects projectsData={content.projects} /><AILab onOpenChat={openChat} /><Contact /></main>
    <SiteFooter />
    <FloatingChatWrapper />
  </>;
}

function FloatingChatWrapper() {
  const [chatRequest, setChatRequest] = useState({ id: 0, question: '' });
  useEffect(() => {
    const handler = (event) => { setChatRequest((current) => ({ id: current.id + 1, question: event.detail?.question || '' })); };
    window.addEventListener('milichat-open', handler);
    return () => window.removeEventListener('milichat-open', handler);
  }, []);
  return <FloatingChat openRequest={chatRequest.id} initialQuestion={chatRequest.question} />;
}

export default function App() {
  const pathname = window.location.pathname.replace(/\/$/, '');
  if (pathname === '/admin') return <AdminDashboard />;
  if (pathname === '/embed') return <EmbedChat />;
  return <PortfolioApp />;
}
