# Oniya Folio

Resume profile builder, job description (JD) match scorer, and tailored resume studio powered by **Oniya Core UI**, **Svelte 5**, and browser-local **Mink 1.5B** AI (`@nio-labs/web-sdk` + `@wllama/wllama`).

- **Live Demo (GitHub Pages):** https://oniya-labs.github.io/oniya-folio/
- **LoRA Release Pack:** [`v0.1.0-loras`](https://github.com/oniya-labs/oniya-folio/releases/tag/v0.1.0-loras)

## Features

- **Master Profile & Resume Parser**: Import PDF/text resumes (`pdfjs-dist`), normalize sections, and persist locally in `localStorage`.
- **Deterministic JD Match Scoring**: Parses job descriptions (and `JobPosting` JSON-LD from URLs) to compute keyword/skill coverage and before/after tailoring deltas.
- **Browser-Local AI Tailoring (Mink 1.5B)**: Runs completely in-browser via WebGPU or WASM SIMD with 8 task-specific LoRAs (`summary`, `bullets`, `prose`, `weave`, `skills`, `parser`, `tone`, `verify`), fetched lazily on demand from the `v0.1.0-loras` release and cached in OPFS/IndexedDB.
- **Theme Presets & Print-Ready Sheet**: Full light/dark themes and presets from `@oniya-labs/ui`.

## Development

```bash
npm install
npm test
npm run dev
```

In `vite dev` / `vite preview`, Vite includes built-in middleware for:
- `/api/fetch-jd` — fetches and extracts job descriptions server-side to avoid browser CORS blocks.
- `/lora/*.tar.gz` — streams LoRA weights on demand from `v0.1.0-loras` when `public/lora/` is not present locally.

## Production & GitHub Pages Build

```bash
VITE_BASE=/oniya-folio/ npm run build
```

Pushes to `main` automatically run `npm test`, build with `VITE_BASE=/oniya-folio/`, and deploy `dist/` via `.github/workflows/deploy-pages.yml`.

> **Note for static deployments:** Set `VITE_FETCH_JD_URL` at build time if you want URL-based JD fetching routed through your own CORS-enabled proxy endpoint; otherwise direct `fetch()` fallback is used and pasting JD text works offline.
