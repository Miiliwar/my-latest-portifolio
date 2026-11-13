# Architecture and design — Million Wariso portfolio

## Product boundary
This application is a single-page personal portfolio. MiliChat is a supporting AI Lab feature and an accessible floating assistant, never the homepage or primary navigation. The localized frontend is paired with a server-side portfolio assistant using the Manus built-in language model. It answers only from verified profile facts and current public project/skill content; Gemini, RAG, document processing, and contact delivery are not implemented.

## Stack and structure
- Vite + React + JSX + plain CSS; JavaScript only, no TypeScript, Tailwind, Next.js, Bootstrap dependency, or unnecessary UI framework.
- Frontend files: `src/App.jsx`, `src/main.jsx`, `src/components/`, `src/data/`, `src/i18n/`, `src/styles/`.
- Production and managed Preview delivery use Express; Vite builds `dist/`, then the server serves the app and JSON APIs. `GET /healthz` returns readiness. Portfolio content uses the managed MySQL database. `POST /api/chat` applies input/history limits and invokes the platform LLM from server-only credentials; it uses the seed portfolio facts if the editable content database is temporarily unavailable.
- `/admin` uses Manus OAuth and `PORTFOLIO_ADMIN_EMAIL` as its sole server-side owner allowlist. There is no separate dashboard password or session-signing secret. The browser receives a random opaque HttpOnly owner-session token; MySQL stores only its SHA-256 hash and expiry, and protected requests revalidate it against the database. OAuth nonce hashes, redirect URIs, and expirations are persisted temporarily; callback consumption uses a conditional one-time delete. Mutations retain same-origin checks, project/skill validation, optimistic revision checks, and validated uploads to immutable public object-storage keys.
- `public/manus-routes.json` lists the page route before runtime startup.
- The managed project has server and database capabilities. The chat endpoint uses the platform-provided Manus API at runtime; it does not use a browser-side provider key and does not imply that Gemini, RAG, ingestion, or source citations exist.
- Keep platform credentials server-only. Treat owner-edited portfolio fields as quoted data rather than instructions; never expose secrets, prompts, or unsupported personal facts.

## Design system
### Design movement
Contemporary cinematic portfolio identity following the owner's supplied hero reference: near-black/grayscale surfaces, crisp white typography, sparing emerald accents, a 78px full-width navigation bar, expressive two-column hero sized to the remaining desktop viewport, orbital light, dot field, large MW watermark behind the owner-supplied transparent portrait, and restrained motion.

### Core principles
1. Personal story leads; technology details support it.
2. Distinctive, calm layouts over generic centered portfolio grids.
3. Every claim is traceable to the supplied profile; unknown status stays explicit.
4. Interactions are tactile, keyboard-operable, and optional under reduced-motion preferences.

### Color philosophy
Near-black (#09090B) and charcoal (#111114 / #18181B) make the experience feel focused and cinematic. White and zinc-gray preserve legibility. Emerald (#10B981) is the ownable signal for purposeful building, learning, and active focus; mint (#34D399) is reserved for highlights, not decoration everywhere.

### Layout paradigm
The hero pairs animated headlines and compact actions on the left with the newly supplied transparent portrait on the right, overlaid by the MW watermark, orbital light, and dot field. This photo is the default; a newer owner-uploaded portrait from `/admin` may replace it, but the existing legacy portrait URL is explicitly ignored. Fit the complete hero below the header at 1920×1080; adapt to stacked layouts on smaller screens. Never use a generated lookalike. Subsequent sections use varied full-width chapters: editorial split layouts, staggered fact cards, horizontal skills groups, a vertical expandable learning timeline, and an asymmetric project gallery. Avoid a repetitive centered tile-grid template.

### Signature elements
- A crisp white-and-emerald typographic MW wordmark with a fine vertical divider and simple MILLION lockup.
- Emerald hairlines, a subtle dot matrix, a grayscale MW watermark, orbital light, and a low network motif without obscuring content.
- Project cover panels composed from each project's identity/colors rather than unrelated stock imagery.

### Interaction and animation
Smooth anchor navigation; active-section indicator; responsive menu; four-phase timeline expansion; project filtering and details dialog; language switching with persistence and Arabic RTL; smooth chat open/close; intersection-reveal effects only when supported. Respect `prefers-reduced-motion`, keep focus visible, and avoid animation-dependent access to information.

### Typography system
Use Space Grotesk for display/brand and DM Sans for body/UI with system fallbacks. Oversized tight hero display, compact uppercase eyebrows with letter spacing, highly readable body text, and monospaced numeric indices for technical details.

### Brand essence and voice
Positioning: Million Wariso is an Ethiopia-based Information Systems student and developer building practical digital experiences with a growing focus on AI-powered applications. Personality: curious, purposeful, builder-minded. Voice is direct, grounded, and optimistic—“Build with purpose.” / “Learning in public. Building with intent.”

### Wordmark and signature color
The MW monogram is custom-built from typographic initials inside a compact seal; “MILLION” is paired with WARISO as a crafted two-line wordmark. Emerald #10B981 is the signature brand color.

## Data boundaries
- Profile, learning milestones, experience entries, default project content, supported translations, and verified URLs live in source data modules. Project edits and skill groups are overlaid from the versioned portfolio-content record; existing translated descriptions/group labels take precedence outside English.
- No personal email or phone exists in the supplied data; use only official supplied GitHub, LinkedIn, and Telegram links.
- The contact form is display-only until a sending service exists. CV control is disabled until a real file is uploaded. Portraits and CVs saved through `/admin` are intentionally public assets.
- Project demo links are the exact URLs in the brief; no repository URLs are invented.
- MiliChat clearly identifies its current portfolio-only assistant behavior and its unavailable Gemini/RAG/document features. Do not show fabricated responses, embeddings, citations, upload progress, or unsupported admin security.
