# portfolio2

React + Vite + Tailwind CSS portfolio exported from Figma Make and adapted for local development.

## Development Server

Run `npm install`, then `npm run dev` to start Vite at http://127.0.0.1:5173. Use `npm.cmd` if PowerShell blocks the npm script wrapper. Dependencies are already installed in this checkout. pnpm is optional; the original export lockfile is retained.

- Validation: `npm run build` runs the TypeScript check and production build. `npm run preview` serves the built output at http://127.0.0.1:4173.
- Interaction checks: `npm test` covers the cloister assets, animation, playback and reading controls. Quickview is three short pages in `src/components/ResumePage.tsx`: the home page (`/`, one screen), `/experience` and `/projects` (addresses in `src/state/pages.ts`; a new page also needs a rewrite in `vercel.json`); the cinematic cloister is an extra at `/film`, in `src/components/CinematicPortfolio.tsx` and `src/three/CloisterView.tsx`. Any other address shows the 404 page in `src/components/NotFound.tsx`; the build copies `index.html` to `dist/404.html`, which Vercel serves with a 404 status. The vertical story in `docs/interaction-effects.md` describes the previous design.
- Hot reload: Changes to source files are reflected immediately

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and the usual starting point for UI work
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.ts` - Vite configuration with React, Tailwind CSS v4, and the `@` alias for `src`; no Figma runtime is required
- `.mise.toml` - Toolchain versions for Node.js and pnpm

## Dependencies

- Runtime: React 19 and React DOM 19
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8, TypeScript 5.7, and `@vitejs/plugin-react`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.

Tailwind emits utility classes in `@layer utilities`, and CSS outside any cascade layer overrides every layer regardless of specificity. Put global element styles, such as resets and defaults for `body`, headings, `button`, or `input`, inside `@layer base { ... }` so utility classes on those elements still apply. Tailwind's Preflight already applies `box-sizing: border-box`, removes default margins, and sets `font: inherit` on form controls, so do not repeat those rules.

## Code quality

- Use double quotes for strings containing apostrophes (`"We're here to help"`), or escape them in single-quoted strings. An unescaped apostrophe in a single-quoted string breaks the build.
- Ensure JSX tags are closed and braces are balanced.
- Export components as default exports.
