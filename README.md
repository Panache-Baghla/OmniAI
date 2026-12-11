# OmniAI

Standalone frontend application built with React, TanStack Start, Tailwind CSS, and Radix UI.

All external APIs, cloud backends, and third-party platform integrations have been removed. Authentication, conversations, messages, and projects are stored locally in the browser via `localStorage`.

## Development

You need Node.js and npm (or Bun) installed locally:

```sh
npm install
npm run dev
```

Build for production:

```sh
npm run build
npm run preview
```

## Stack

- **React 19** with **TanStack Start** (file-based routing, SSR entry in `src/server.ts`)
- **Tailwind CSS 4** via `@tailwindcss/vite`
- **Radix UI** + **shadcn/ui** components (`src/components/ui`)
- **KaTeX** + `react-markdown` for math/markdown rendering
- **Vitest** + Testing Library for tests

## Project layout

```
src/
  components/
    omni/       # app-specific UI: ChatApp, AuthScreen, Markdown, OmniLogo
    ui/         # shadcn/ui primitives
  hooks/        # use-auth, use-mobile
  lib/          # error capture/page, greeting, utils
  routes/       # TanStack Start routes (__root, index)
  test/         # vitest setup and routing tests
  router.tsx    # router creation
  server.ts     # server entry
  start.ts      # client entry
  styles.css    # Tailwind entry + design tokens
public/         # static assets
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm test` | Run tests once |
| `npm run test:watch` | Run tests in watch mode |
