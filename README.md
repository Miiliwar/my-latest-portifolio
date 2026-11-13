# Million Wariso — Portfolio

A responsive React/JavaScript personal portfolio with English, Amharic, Afaan Oromo, and Arabic interfaces. It includes profile, skills, learning journey, experience/leadership entries, seven project cards, a MiliChat AI Lab showcase, and an accessible floating chat interface.

## Development

```sh
pnpm install
pnpm run dev
pnpm test
pnpm run build
pnpm start
```

`pnpm run dev` builds the frontend and runs the Express server on port `3000`, matching the production container so the portfolio APIs work in Preview (without Vite hot reload). `pnpm start` runs Express against the existing `dist/` build and exposes `/healthz`. MiliChat endpoints remain explicitly unconfigured; they do not simulate Gemini/RAG. Publishing is a separate action.

## Owner dashboard

Open `/admin` and sign in with the Manus account whose email is allowlisted for this project. There is no separate dashboard password or session-signing secret. `PORTFOLIO_ADMIN_EMAIL` is checked only on the server after Manus OAuth returns the account identity. Owner sessions use random opaque HttpOnly cookies; only SHA-256 token hashes and expirations are stored in MySQL, and protected requests validate the session against that database record. OAuth nonce hashes are also stored temporarily and consumed once at callback. Content edits persist in the managed MySQL database with revision conflict protection; uploaded assets use immutable public storage keys. Replaced/removed objects are not physically deleted. OAuth sign-in and file delivery depend on Manus runtime services and still need live Preview verification.

## Editing content

- Profile and project URLs/tags: `src/data/content.js`
- Translated portfolio and interface copy: `src/i18n/translations/{en,am,om,ar}.js`
- Language persistence and Arabic document direction: `src/i18n/LanguageContext.jsx`
- Page sections and interactions: `src/App.jsx`
- Design system, responsive layouts, and reduced-motion behavior: `src/styles.css`
- Edit projects, skills, portrait, and CV through the owner dashboard at `/admin`.

## Integration status

The portfolio does not claim that Gemini, RAG, cross-language retrieval, or document ingestion is configured. The floating chat honestly reports when no service is connected. A future backend can be connected through `VITE_MILICHAT_API_URL`; it should accept a `POST` JSON body with `{ question, language, history }` and return `{ answer, citations? }`. The client sends `language: "auto"` unless the visitor makes a manual selection. Implement any future `/admin/knowledge` route with separate server-side authorization.

The contact form is intentionally disabled until a real delivery service and server-side validation are configured. No email address or phone is displayed on the portfolio. A CV control becomes available only after the owner uploads an actual PDF through the admin dashboard.

## Truthful profile data

Experience records have no invented dates. The Oromia State University role is flagged for status/date verification. Project demo links are only those supplied in the project brief; repository links are not invented. The portfolio metadata and route manifest are in `index.html` and `public/manus-routes.json`.
